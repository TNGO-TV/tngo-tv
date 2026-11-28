import { transpileFixture } from "../../tests/support/fixture-logger.mjs";

import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { build } from "esbuild";
import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { publicProfileFixture } from "../../tests/helpers/public-profile-fixture.mjs";
import { load } from "../../tests/helpers/studios-fixture.mjs";
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = resolve(root, ".sites-runtime/business-browser"),
  evidence = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR || ".sites-runtime/evidence/business-browser",
  );
await mkdir(out, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents:
      'import React from "react";import{createRoot}from"react-dom/client";import Profile from "./app/brand-studio/brand-public-profile";import "./app/globals.css";import "./app/brand-studio/brand-studio.css";import "./app/brand-studio/studio-portal.css";createRoot(document.getElementById("root")).render(<main className="bsPage" style={{padding:16}}><Profile channelSlug="new-manufacturer" profileKind="business" canEdit={true} isOwner={true}/></main>);',
    resolveDir: root,
    sourcefile: "business-fixture.tsx",
    loader: "tsx",
  },
  bundle: true,
  conditions: ["style"],
  external: ["/studio/portal/*"],
  format: "esm",
  outdir: out,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"development"' },
});
const f = await publicProfileFixture(undefined, { channelKind: "business" });
let actor = "owner@fixture.test";
for (const slot of ["logo_on_light", "channel_hero", "channel_hero_mobile"]) f.artwork(slot);
const requests = await load("lib/server/request.ts", {
  getD1: () => f.db,
  getCustomerContext: () => null,
  ...(await load("lib/server/crypto.ts")),
});
const identityIngress = {
  actorEmail: () => actor,
  actorUserId: () => "clerk:user_fixture",
  ownerIdentityAllowed: () => true,
};
const guards = await load("lib/server/brand-studio.ts", {
  getD1: () => f.db,
  sha256Hex: f.deps.sha256Hex,
  apiError: requests.apiError,
  requestId: requests.requestId,
  requireSameOrigin: requests.requireSameOrigin,
  ...identityIngress,
});
const owner = await load("lib/server/studio.ts", {
  ...f.deps,
  ...requests,
  ownerIdentityAllowed: () => true,
  requireActor: () => ({ actor, response: null }),
});
const business = await load("lib/server/business-public-profiles.ts", f.helpers);
const identity = await load("lib/server/channel-identity-review.ts", f.deps);
const deps = { ...f.deps, ...requests, ...guards, ...owner, ...business, ...identity };
const editor = await load("app/api/brand-studio/channels/[slug]/business-profile/route.ts", deps);
const review = await load("app/api/studio/business-public-profiles/[slug]/route.ts", deps);
const identityRoute = await load("app/api/studio/channel-identities/[slug]/route.ts", deps);
async function jsx(file, bindings) {
  const source = await readFile(resolve(root, file), "utf8"),
    ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = "__business_browser_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...bindings };
  const prefix =
    "const {" +
    Object.keys(globalThis[key]).join(",") +
    "}=globalThis[" +
    JSON.stringify(key) +
    "];\n";
  const js = transpileFixture(prefix + body, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.React,
    },
  }).outputText;
  try {
    return await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  } finally {
    delete globalThis[key];
  }
}
const publicPage = await jsx("app/businesses/[slug]/page.tsx", {
  ...business,
  notFound: () => {
    throw Object.assign(Error("not found"), { status: 404 });
  },
});
const css = (
  await Promise.all(
    [
      "app/public-frame.css",
      "app/manufacturers/[slug]/official-channel.css",
      "app/manufacturers/brand-channel-standard.css",
      "app/manufacturers/brand-channel-masthead.css",
    ].map((p) => readFile(resolve(root, p), "utf8")),
  )
).join("\n");
const html = (body) =>
  '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/stdin.css"><style>' +
  css +
  "</style></head><body>" +
  body +
  "</body></html>";
const server = createServer(async (req, res) => {
  try {
    const base = "http://127.0.0.1:" + server.address().port,
      url = new URL(req.url, base);
    let response;
    if (url.pathname.startsWith("/api/v1/business-artwork/"))
      response = new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#171d18"/><text x="80" y="160" fill="#c6e600" font-size="48">ARTWORK FIXTURE</text></svg>',
        { headers: { "content-type": "image/svg+xml" } },
      );
    else if (url.pathname.startsWith("/api/")) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(body.length ? { body } : {}),
      });
      const route = url.pathname.startsWith("/api/studio/channel-identities/")
        ? identityRoute
        : url.pathname.startsWith("/api/studio/business-public-profiles/")
          ? review
          : editor;
      response = await route[req.method](request, {
        params: Promise.resolve({ slug: f.channelId }),
      });
    } else if (["/stdin.js", "/stdin.css"].includes(url.pathname))
      response = new Response(await readFile(resolve(out, url.pathname.slice(1))), {
        headers: { "content-type": url.pathname.endsWith(".js") ? "text/javascript" : "text/css" },
      });
    else if (
      ["/studio/portal/Inter.ttf", "/studio/portal/BarlowCondensed-SemiBold.ttf"].includes(
        url.pathname,
      )
    )
      response = new Response(await readFile(resolve(root, "public" + url.pathname)), {
        headers: { "content-type": "font/ttf" },
      });
    else if (url.pathname.startsWith("/businesses/"))
      response = new Response(
        html(
          renderToStaticMarkup(
            await publicPage.default({ params: Promise.resolve({ slug: f.channelId }) }),
          ),
        ),
        { headers: { "content-type": "text/html" } },
      );
    else if (url.pathname === "/")
      response = new Response(
        html('<div id="root"></div><script type="module" src="/stdin.js"></script>'),
        { headers: { "content-type": "text/html" } },
      );
    else response = new Response(null, { status: 404 });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    res.writeHead(error.status || 500);
    res.end(error.status === 404 ? "Not found" : String(error.message));
  }
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = "http://127.0.0.1:" + server.address().port;
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  ...(process.env.TNGO_CHROMIUM_PATH ? { executablePath: process.env.TNGO_CHROMIUM_PATH } : {}),
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
page.setDefaultTimeout(6000);
await page.route("**/*", (route) =>
  route.request().url().startsWith(base) ? route.continue() : route.abort(),
);
const results = [],
  errors = [];
page.on("pageerror", (error) => errors.push(error.message));
async function scenario(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
  } catch (error) {
    results.push({
      name,
      passed: false,
      error: error.message,
      body: (await page.locator("body").innerText()).slice(0, 2400),
    });
  }
}
const status = (text) => page.getByRole("status").filter({ hasText: text });
try {
  await scenario(
    "Business draft saves real services and keeps its public page unavailable",
    async () => {
      await page.goto(base);
      await page
        .getByRole("textbox", { name: /^Business introduction/ })
        .fill("A business introduction prepared for review.");
      await page
        .getByRole("textbox", { name: /^Public contact page/ })
        .fill("https://business.example/contact");
      await page.getByRole("button", { name: "Add product or service", exact: true }).click();
      await page
        .getByRole("textbox", { name: /^Product or service title/ })
        .fill("Product servicing");
      await page
        .getByRole("textbox", { name: /^Product or service description/ })
        .fill("Arrange product servicing with the business.");
      await page
        .getByRole("textbox", { name: /^Product or service destination/ })
        .fill("https://business.example/services");
      await page.getByRole("button", { name: "Save profile draft", exact: true }).click();
      await status("Draft saved").waitFor();
      assert.equal((await page.request.get(base + "/businesses/" + f.channelId)).status(), 404);
    },
  );
  await scenario(
    "Owner explicitly verifies identity then reviews and publishes the saved Business page",
    async () => {
      const identityPanel = page.getByRole("group", { name: "Owner identity review", exact: true });
      await identityPanel
        .getByRole("textbox", { name: /^Identity review reason/ })
        .fill("Verified business record and delegated authority");
      await identityPanel
        .getByRole("textbox", { name: /^Evidence reference/ })
        .fill("fixture:business-record:business-1");
      await identityPanel
        .getByRole("checkbox", { name: /I reviewed the identity evidence/ })
        .check();
      await identityPanel.getByRole("button", { name: "Verify identity", exact: true }).click();
      await page.getByText("Current identity: verified.", { exact: false }).waitFor();
      assert.equal((await page.request.get(base + "/businesses/" + f.channelId)).status(), 404);
      await page
        .getByRole("textbox", { name: /^Official channel authorship disclosure/ })
        .fill("This business manages its official TNGo page.");
      await page.getByRole("checkbox", { name: /I reviewed the saved profile/ }).check();
      await page.getByRole("button", { name: "Publish reviewed profile", exact: true }).click();
      await status("Reviewed profile published").waitFor();
      const publicResponse = await page.request.get(base + "/businesses/" + f.channelId);
      assert.equal(publicResponse.status(), 200);
      assert.match(await publicResponse.text(), /Product servicing/);
      assert.equal(
        f.raw
          .prepare(
            "SELECT count(*) n FROM channel_audit_events WHERE action='channel_identity.verified'",
          )
          .get().n,
        1,
      );
    },
  );
  await scenario(
    "Public Business components fit desktop and mobile without private identity evidence",
    async () => {
      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: 1000 });
        await page.goto(base + "/businesses/" + f.channelId);
        await page.getByRole("heading", { name: "Products & services", exact: true }).waitFor();
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
          true,
        );
        assert.doesNotMatch(
          await page.locator("body").innerText(),
          /fixture:business-record|owner@fixture|private recipient/i,
        );
        await page.screenshot({
          path: resolve(evidence, "business-" + width + ".png"),
          fullPage: true,
        });
      }
    },
  );
  await scenario(
    "Revoked identity removes the public page and re-verification alone cannot republish it",
    async () => {
      await page.goto(base);
      const panel = page.getByRole("group", { name: "Owner identity review", exact: true });
      await panel
        .getByRole("textbox", { name: /^Identity review reason/ })
        .fill("Identity evidence was withdrawn in this fixture");
      await panel
        .getByRole("textbox", { name: /^Evidence reference/ })
        .fill("fixture:revoked-evidence:business-1");
      await panel.getByRole("button", { name: "Revoke verification", exact: true }).click();
      await page.getByText("Current identity: pending.", { exact: false }).waitFor();
      assert.equal((await page.request.get(base + "/businesses/" + f.channelId)).status(), 404);
      await panel
        .getByRole("textbox", { name: /^Identity review reason/ })
        .fill("Replacement identity evidence reviewed");
      await panel
        .getByRole("textbox", { name: /^Evidence reference/ })
        .fill("fixture:new-evidence:business-1");
      await panel.getByRole("checkbox", { name: /I reviewed the identity evidence/ }).check();
      await panel.getByRole("button", { name: "Verify identity", exact: true }).click();
      await page.getByText("Current identity: verified.", { exact: false }).waitFor();
      assert.equal((await page.request.get(base + "/businesses/" + f.channelId)).status(), 404);
    },
  );
  await scenario(
    "Revoked account cannot read the Business draft through actual workspace authorization",
    async () => {
      actor = "outside@fixture.test";
      await page.reload();
      await page.getByRole("alert").waitFor();
      assert.equal(await page.getByRole("textbox", { name: /^Business introduction/ }).count(), 0);
      assert.equal(
        (
          await page.request.get(
            base + "/api/brand-studio/channels/" + f.channelId + "/business-profile",
          )
        ).status(),
        403,
      );
    },
  );
} finally {
  await browser.close();
  await new Promise((done) => server.close(done));
  f.close();
  const report = {
    provenance:
      "VPS Chromium; actual Business editor and public component, APIs, membership guards, publication/identity services, migrated SQLite. Verified sign-in ingress and approved artwork pixels are synthetic fixtures. All external delivery blocked; no live identities or publication.",
    results,
    browserErrors: errors,
  };
  await writeFile(resolve(evidence, "results.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2));
  if (results.some((result) => !result.passed) || errors.length) process.exitCode = 1;
}
