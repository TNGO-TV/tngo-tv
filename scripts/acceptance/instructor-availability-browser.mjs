import { transpileFixture, fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { instructorAvailabilityFixture } from "../../tests/helpers/instructor-availability-fixture.mjs";
import { load } from "../../tests/helpers/studios-fixture.mjs";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/instructor-availability-browser"),
  evidence = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR || ".sites-runtime/evidence/instructor-availability-browser",
  );
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents:
      'import React from"react";import{createRoot}from"react-dom/client";import Panel from"./app/instructors/[slug]/availability-panel";import"./app/globals.css";import"./app/v11.css";import"./app/academy/academy.css";import"./app/instructors/[slug]/instructor.css";createRoot(document.getElementById("availability-root")).render(<Panel slug="availability-instructor"/>);',
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  conditions: ["style"],
  external: ["/studio/portal/*"],
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "verified-session-ingress",
      setup(b) {
        b.onResolve({ filter: /^@clerk\/react$/ }, () => ({ path: "clerk", namespace: "fixture" }));
        b.onResolve({ filter: /account-panel$/ }, () => ({
          path: "account",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            args.path === "account"
              ? "export const useCustomerSessionEnabled=()=>true;"
              : args.path === "link"
                ? 'import React from"react";export default function Link(props){return <a {...props}/>}'
                : 'import{useEffect,useState}from"react";let state={isLoaded:true,isSignedIn:true,userId:"user_availability",sessionId:"session_a"};const listeners=new Set();window.__setAuth=value=>{state=value;for(const listener of listeners)listener(state)};export function useAuth(){const[value,set]=useState(state);useEffect(()=>{listeners.add(set);return()=>listeners.delete(set)},[]);return value}',
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.TNGO_CHROMIUM_PATH,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
try {
  for (const width of [390, 1440]) {
    const f = await instructorAvailabilityFixture(),
      errors = [];
    let hold = false,
      release,
      entered,
      gatewayStatus = null;
    const reached = () =>
      new Promise((resolve) => {
        entered = resolve;
      });
    const profile = await load("lib/server/instructor-public-profiles.ts", {
      getD1: () => f.db,
      listPublishedAcademyCoursesByInstructor: async () => [],
    });
    // Actual page function; courses and footer are outside this panel acceptance.
    const ts = (await import("typescript")).default;
    const source = await readFile(resolve(root, "app/instructors/[slug]/page.tsx"), "utf8");
    const ast = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true);
    const body = ast.statements
      .filter((n) => !ts.isImportDeclaration(n))
      .map((n) => n.getFullText(ast))
      .join("\n");
    const key = "__availabilityPage_" + width;
    globalThis[key] = {
      React,
      ...profile,
      Link: (props) => React.createElement("a", props),
      notFound: () => {
        throw Object.assign(Error("Not found"), { status: 404 });
      },
      InstructorAvailabilityPanel: () => React.createElement("div", { id: "availability-root" }),
      CourseGrid: () => React.createElement("p", null, "No courses published yet."),
      AcademyFooter: () => null,
    };
    const js = transpileFixture(
      "const{" +
        Object.keys(globalThis[key]).join(",") +
        "}=globalThis[" +
        JSON.stringify(key) +
        "];\n" +
        body,
      {
        fileName: "page.tsx",
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.React,
        },
      },
    ).outputText;
    const pageModule = await import(
      "data:text/javascript;base64," + Buffer.from(js).toString("base64")
    );
    delete globalThis[key];
    const server = createServer(async (req, res) => {
      try {
        const origin = "http://127.0.0.1:" + server.address().port,
          url = new URL(req.url, origin);
        let response;
        if (url.pathname.startsWith("/api/")) {
          const chunks = [];
          for await (const chunk of req) chunks.push(chunk);
          response = await f.dispatch(
            new Request(url, {
              method: req.method,
              headers: req.headers,
              body: Buffer.concat(chunks),
            }),
          );
          if (gatewayStatus)
            response = new Response("<html>Private gateway detail</html>", {
              status: gatewayStatus,
              headers: { "content-type": "text/html" },
            });
        } else if (["/fixture.js", "/fixture.css"].includes(url.pathname))
          response = new Response(await readFile(resolve(scratch, url.pathname.slice(1))), {
            headers: {
              "content-type": url.pathname.endsWith(".js") ? "text/javascript" : "text/css",
            },
          });
        else if (/^\/studio\/portal\/[a-zA-Z0-9_.-]+\.(ttf|svg|png)$/.test(url.pathname))
          response = new Response(await readFile(resolve(root, "public" + url.pathname)));
        else if (url.pathname === "/instructors/" + f.slug) {
          const markup = renderToStaticMarkup(
            await pageModule.default({ params: Promise.resolve({ slug: f.slug }) }),
          );
          response = new Response(
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><body>' +
              markup +
              '<script type="module" src="/fixture.js"></script></body></html>',
            { headers: { "content-type": "text/html" } },
          );
        } else response = new Response(null, { status: 404 });
        if (hold && url.pathname.startsWith("/api/")) {
          hold = false;
          entered?.();
          await new Promise((r) => (release = r));
        }
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
      } catch (error) {
        res.writeHead(500);
        res.end(String(error.message));
      }
    });
    // Node IncomingMessage.headers is a value, not a fetch Headers accessor.
    server.listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const base = "http://127.0.0.1:" + server.address().port,
      context = await browser.newContext({ viewport: { width, height: 960 } }),
      page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await context.route("**/*", (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    try {
      await page.goto(base + "/instructors/" + f.slug);
      await page.getByRole("heading", { name: "Reviewed Instructor" }).waitFor();
      const date = page.getByLabel("Starting date", { exact: true }),
        zone = page.getByLabel("Time zone", { exact: true }),
        button = page.getByRole("button", { name: "Check available times", exact: true });
      await date.fill("2026-11-01");
      await zone.selectOption("UTC");
      await button.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("status").filter({ hasText: "1 available time found" }).waitFor();
      assert.equal(await page.locator(".instructorSlots li").count(), 1);
      assert.equal(await page.getByRole("button", { name: /reserve|book now/i }).count(), 0);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.screenshot({
        path: resolve(evidence, "available-" + width + ".png"),
        fullPage: true,
      });
      results.push({
        width,
        name: "Actual Instructor page and keyboard availability check show only scoped times, no reservation or price",
        passed: true,
      });
      await zone.selectOption("America/New_York");
      assert.equal(await page.locator(".instructorSlots li").count(), 0);
      await button.click();
      await page.getByRole("status").filter({ hasText: "1 available time found" }).waitFor();
      assert.match(await page.locator(".instructorSlots time").innerText(), /7:00 AM EST/);
      results.push({
        width,
        name: "Timezone change clears stale slots and renders the exact UTC observation after daylight-saving change",
        passed: true,
      });
      f.control.mode = "none";
      await button.click();
      await page.getByRole("status").filter({ hasText: "No available times" }).waitFor();
      assert.equal(await page.locator(".instructorSlots li").count(), 0);
      f.control.configured = false;
      await button.click();
      await page.getByRole("alert").filter({ hasText: "not open" }).waitFor();
      assert.equal(
        await page.getByRole("status").filter({ hasText: "No available times" }).count(),
        0,
      );
      results.push({
        width,
        name: "An empty calendar remains distinct from an unconfigured offering",
        passed: true,
      });
      f.control.configured = true;
      f.control.mode = "outage";
      await button.click();
      await page.getByRole("alert").filter({ hasText: "could not load" }).waitFor();
      assert.doesNotMatch(await page.locator("body").innerText(), /private remote token/);
      f.control.mode = "available";
      await button.click();
      await page.getByRole("status").filter({ hasText: "1 available time found" }).waitFor();
      results.push({
        width,
        name: "Native outage hides prior slots and retry recovers without exposing provider detail",
        passed: true,
      });
      for (const status of [401, 403]) {
        gatewayStatus = status;
        await button.click();
        await page.getByRole("alert").filter({ hasText: "Sign in again" }).waitFor();
        await page.getByRole("link", { name: "Sign in", exact: true }).waitFor();
        assert.doesNotMatch(
          await page.locator("body").innerText(),
          /Private gateway|Unexpected token/,
        );
        assert.equal(await page.locator(".instructorSlots li").count(), 0);
      }
      results.push({
        width,
        name: "Non-JSON401/403 still clear data and expose the correct sign-in action",
        passed: true,
      });
      gatewayStatus = 503;
      await button.click();
      await page.getByRole("alert").filter({ hasText: "could not load" }).waitFor();
      assert.doesNotMatch(
        await page.locator("body").innerText(),
        /Private gateway|Unexpected token/,
      );
      gatewayStatus = null;
      await button.click();
      await page.getByRole("status").filter({ hasText: "1 available time found" }).waitFor();
      results.push({
        width,
        name: "Malformed gateway outage shows a fixed friendly error and supports successful retry",
        passed: true,
      });
      const waiting = reached();
      hold = true;
      await button.click();
      await waiting;
      assert.equal(await date.isDisabled(), true);
      assert.equal(await zone.isDisabled(), true);
      f.control.user = { ...f.control.user, accountUserId: "clerk:user_other" };
      await page.evaluate(() =>
        window.__setAuth({
          isLoaded: true,
          isSignedIn: true,
          userId: "user_other",
          sessionId: "session_b",
        }),
      );
      await page.getByRole("button", { name: "Check available times", exact: true }).waitFor();
      release();
      await page.waitForTimeout(100);
      assert.equal(await page.locator(".instructorSlots li").count(), 0);
      results.push({
        width,
        name: "Current controls lock during a request and a late old-account reply cannot restore prior availability",
        passed: true,
      });
      await page.evaluate(() =>
        window.__setAuth({ isLoaded: true, isSignedIn: false, userId: null, sessionId: null }),
      );
      await page.getByRole("link", { name: "Sign in to check available times" }).waitFor();
      assert.equal(await page.locator("input").count(), 0);
      results.push({
        width,
        name: "Signed-out session removes the protected availability controls",
        passed: true,
      });
      assert.deepEqual(errors, []);
    } finally {
      release?.();
      await context.close();
      await new Promise((r) => server.close(r));
      f.close();
    }
  }
} finally {
  await browser.close();
}
const report = {
  scope:
    "Actual Instructor page function and React panel, endpoint and native calendar parser, migrated SQLite. Synthetic verified-session ingress and native records/calendar. Courses/footer excluded. No provider activation, native booking mutation or real login.",
  results,
};
await writeFile(resolve(evidence, "results.json"), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report));
