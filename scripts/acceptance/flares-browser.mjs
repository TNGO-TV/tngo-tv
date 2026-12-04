import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { flaresAcceptanceFixture } from "../../tests/helpers/flares-acceptance-fixture.mjs";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/flares-browser"),
  evidence = resolve(
    root,
    process.env.TNGO_EVIDENCE_DIR || ".sites-runtime/evidence/flares-browser",
  );
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents:
      'import React from "react";import{createRoot}from"react-dom/client";import Page from "./app/watch/short-form/page";Page({searchParams:Promise.resolve(Object.fromEntries(new URLSearchParams(location.search)))}).then(page=>createRoot(document.getElementById("root")).render(page));',
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "fixture-ingress",
      setup(b) {
        b.onResolve({ filter: /site-header$/ }, () => ({ path: "header", namespace: "fixture" }));
        b.onResolve({ filter: /age-gate$/ }, () => ({ path: "age", namespace: "fixture" }));
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "header"
              ? 'export const SiteHeader=()=> <header style={{padding:16,fontSize:12,color:"#aaa"}}>ISOLATED ACCEPTANCE: actual Flares page/API, synthetic reviewed media and provider capability, one migrated SQLite database.</header>;'
              : a.path === "age"
                ? "export const AgeGateBoundary=()=>null;"
                : 'import React from "react";export default function Link(props){return <a {...props}/>;}',
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.TNGO_CHROMIUM_PATH || undefined,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
  env: { ...process.env, TMPDIR: scratch },
});
const results = [];
try {
  for (const width of [390, 1440]) {
    const f = await flaresAcceptanceFixture(),
      context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage(),
      errors = [],
      calls = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname;
      if (url.origin !== "http://127.0.0.1:5197") return route.abort();
      if (path === "/api/v1/short-form-videos") {
        const response = await f.route.GET(new Request("https://tngo.tv" + path + url.search));
        const body = await response.text();
        assert.doesNotMatch(body, /providerAssetId|storageKey|publicationToken|recipientEmail/);
        calls.push({ query: url.search, status: response.status });
        return route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body,
        });
      }
      if (/^\/api\/v1\/(brand|creator)-artwork\//.test(path))
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600"><rect width="900" height="1600" fill="#263022"/><text x="450" y="800" text-anchor="middle" fill="#d1e520" font-size="55">REVIEWED FIXTURE</text></svg>',
        });
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css")
        return route.fulfill({
          contentType: "text/css",
          body: (
            await Promise.all(
              [
                "app/globals.css",
                "app/v11.css",
                "app/broadcast.css",
                "app/watch/short-form/discovery.css",
              ].map((name) => readFile(resolve(root, name), "utf8")),
            )
          ).join("\n"),
        });
      if (path.startsWith("/fonts/") && /^[a-zA-Z0-9/_-]+\.(woff2?|ttf)$/.test(path))
        try {
          return route.fulfill({ body: await readFile(resolve(root, "public" + path)) });
        } catch {
          return route.abort();
        }
      if (path === "/watch/short-form")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    try {
      const url = "http://127.0.0.1:5197/watch/short-form";
      await page.goto(url);
      await page.getByRole("button", { name: "Load more videos" }).waitFor();
      assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 24);
      assert.equal(await page.locator('a[href="/watch/films/film"]').count(), 0);
      await f.call("publish", { videoFormat: "short_form" });
      await page.reload();
      await page.locator('a[href="/watch/films/film"]').waitFor();
      assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 24);
      const first = page.locator(".shortDiscoveryCard").first();
      assert.equal(await first.getAttribute("href"), "/watch/films/film");
      await first.focus();
      assert.equal(await first.evaluate((el) => el === document.activeElement), true);
      await page.keyboard.press("Tab");
      assert.equal(
        await page
          .locator(".shortDiscoveryBrand")
          .first()
          .evaluate((el) => el === document.activeElement),
        true,
      );
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await page.screenshot({
        path: resolve(evidence, "mixed-flares-" + width + ".png"),
        fullPage: true,
      });
      results.push({
        name: "Reviewed Brand and Creator cards share chronology and accessible mobile/desktop layout",
        width,
        passed: true,
      });
      await page.getByRole("button", { name: "Load more videos" }).click();
      await page.waitForFunction(
        () => document.querySelectorAll(".shortDiscoveryGrid li").length === 26,
      );
      const hrefs = await page
        .locator(".shortDiscoveryCard")
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("href")));
      assert.equal(new Set(hrefs).size, 26);
      assert.equal(await page.getByRole("button", { name: "Load more videos" }).count(), 0);
      results.push({
        name: "Actual mixed database pagination preserves all26 cards without duplication",
        width,
        passed: true,
      });
      await page.goto(url + "?channel=" + f.channel.slug);
      await page.locator('a[href="/watch/films/film"]').waitFor();
      assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 1);
      await f.call("withdraw");
      await page.reload();
      await page.getByRole("heading", { name: "No published short-form videos yet" }).waitFor();
      assert.equal(await f.getPublicCreatorPlayback("film"), null);
      results.push({
        name: "Exact Creator channel filter and withdrawal remove discovery and signed playback",
        width,
        passed: true,
      });
      f.controls.outage = true;
      await page.goto(url);
      await page.getByRole("button", { name: "Try again" }).waitFor();
      f.controls.outage = false;
      await page.getByRole("button", { name: "Try again" }).click();
      await page.getByRole("button", { name: "Load more videos" }).waitFor();
      assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 24);
      await page.goto(url + "?channel=unknown-channel");
      await page.getByRole("heading", { name: "No published short-form videos yet" }).waitFor();
      results.push({
        name: "Source outage retry and unknown-channel empty state recover without invented content",
        width,
        passed: true,
      });
      assert.deepEqual(errors, []);
      assert.ok(calls.some((c) => c.status === 503));
    } finally {
      await context.close();
      f.close();
    }
  }
} finally {
  await browser.close();
}
const record = {
  provenance:
    "Actual Flares page/components, API, Brand and Creator publication services, one fully migrated SQLite per viewport. Synthetic identity/provider capability and pre-reviewed fixture media/artwork; all external network blocked. No live feed, upload, stream request or provider activation.",
  results,
};
await writeFile(resolve(evidence, "results.json"), JSON.stringify(record, null, 2));
console.log(JSON.stringify(record, null, 2));
