import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { captureBridgeFixture } from "../../tests/support/broadcast-capture-bridge-fixture.mjs";
const root = process.cwd(),
  scratch = resolve(
    process.env.TNGO_MEDIA_BROWSER_SCRATCH ||
      resolve(root, ".sites-runtime/broadcast-capture-browser"),
  ),
  evidence = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR ||
      "docs/testing/evidence/BROADCAST-CONTROL-COMPOSITION-20261008/browser",
  );
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents:
      'import React from "react";import{createRoot}from"react-dom/client";import Page from "./app/studio/broadcasts/page";import "./app/globals.css";createRoot(document.getElementById("root")).render(<Page/>);',
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  external: ["/studio/portal/*"],
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "local-link",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, () => ({
          loader: "jsx",
          resolveDir: root,
          contents:
            'import React from "react";export default function Link({children,...props}){return <a {...props}>{children}</a>}',
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.TNGO_CHROMIUM_PATH || undefined,
    chromiumSandbox: true,
    args: ["--disable-dev-shm-usage"],
  }),
  checks = [];
try {
  for (const width of [390, 1440]) {
    const cleanups = [],
      f = await captureBridgeFixture({ after: (fn) => cleanups.push(fn) }, { control: true }),
      context = await browser.newContext({ viewport: { width, height: 1000 } }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route("**/*", async (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.origin !== "http://127.0.0.1:5225") return route.abort();
      if (url.pathname === "/studio/broadcasts")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      if (["/fixture.js", "/fixture.css"].includes(url.pathname))
        return route.fulfill({
          contentType: url.pathname.endsWith("js") ? "text/javascript" : "text/css",
          body: await readFile(resolve(scratch, url.pathname.slice(1))),
        });
      let response;
      const body = req.postData(),
        native = new Request(req.url(), {
          method: req.method(),
          headers: req.headers(),
          ...(body ? { body } : {}),
        });
      if (url.pathname === "/api/studio/broadcasts") response = await f.collection.GET(native);
      else if (url.pathname === "/api/studio/broadcasts/" + f.eventId)
        response = await f.ownerRoute.POST(native, {
          params: Promise.resolve({ eventId: f.eventId }),
        });
      else return route.abort();
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: await response.text(),
      });
    });
    try {
      await page.goto("http://127.0.0.1:5225/studio/broadcasts");
      await page
        .getByText(
          "Waiting for protected capture. You can stop this request before streaming begins.",
          { exact: true },
        )
        .waitFor();
      const stop = page.getByRole("button", { name: "Stop", exact: true });
      assert.equal(await stop.isEnabled(), true);
      await stop.focus();
      await page.keyboard.press("Enter");
      await page.getByText("live encoder · stopped", { exact: true }).waitFor();
      assert.equal(await stop.isEnabled(), false);
      assert.equal(
        f.raw.prepare("SELECT status FROM broadcast_capture_sessions").get().status,
        "interrupted",
      );
      assert.deepEqual(f.providerCalls, ["stop"]);
      assert.equal(
        await page.getByRole("button", { name: "Reveal encoder setup", exact: true }).count(),
        0,
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      assert.deepEqual(errors, []);
      await page.screenshot({ path: resolve(evidence, `stopped-${width}.png`), fullPage: true });
      checks.push({
        width,
        passed: true,
        actualReact: true,
        actualOwnerRoutes: true,
        keyboardStopBeforeInput: true,
        retentionState: "interrupted",
        syntheticProvider: true,
      });
    } finally {
      await context.close();
      for (const cleanup of cleanups.reverse()) await cleanup();
    }
  }
} finally {
  await browser.close();
}
await writeFile(
  resolve(evidence, "results.json"),
  JSON.stringify(
    {
      scope:
        "Actual Broadcast Studio and SQLite routes; synthetic identity/provider, external traffic blocked",
      browserVersion: browser.version(),
      chromiumSandbox: true,
      checks,
    },
    null,
    2,
  ) + "\n",
);
console.log(JSON.stringify(checks));
