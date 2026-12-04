import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/short-form-discovery"),
  evidence = resolve(root, "docs/testing/evidence/SHORT-FORM-DISCOVERY");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/watch/short-form/page';import{PolicyFooter}from'./app/legal/policy-footer';const searchParams=Promise.resolve(Object.fromEntries(new URLSearchParams(location.search)));Page({searchParams}).then(page=>createRoot(document.getElementById('root')).render(<>{page}<PolicyFooter/></>));`,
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
      name: "fixture",
      setup(b) {
        b.onResolve({ filter: /site-header$/ }, () => ({ path: "header", namespace: "fixture" }));
        b.onResolve({ filter: /age-gate$/ }, () => ({ path: "age", namespace: "fixture" }));
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "link", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "header"
              ? `export const SiteHeader=()=>null;`
              : a.path === "age"
                ? `export const AgeGateBoundary=()=>null;`
                : `import React from 'react';export default function Link(p){return <a {...p}/>}`,
        }));
      },
    },
  ],
});
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    env: { ...process.env, TMPDIR: scratch },
  }),
  results = [];
const item = (n) => ({
  id: `fixture-${n}`,
  title: n === 1 ? "An example with a longer title for layout testing" : `Fixture video ${n}`,
  description: "Isolated test fixture only",
  channelSlug: "fixture-brand",
  channelName: "Fixture Brand",
  watchPagePath: `/watch/films/fixture-brand/fixture-${n}`,
  artworkPath: n === 2 ? "/fixture-art.svg" : null,
  durationMs: 90000,
});
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage(),
      errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let mode = "normal",
      failMore = true;
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url()),
        path = url.pathname;
      if (path === "/api/v1/short-form-videos") {
        requests.push({
          channel: url.searchParams.get("channel"),
          cursor: url.searchParams.get("cursor"),
        });
        if (mode === "error" || (url.searchParams.has("cursor") && failMore))
          return route.fulfill({ status: 503, json: { message: "Fixture outage" } });
        if (mode === "skipped" && !url.searchParams.has("cursor"))
          return route.fulfill({ json: { items: [], nextCursor: "fixture-cursor" } });
        if (mode === "empty") return route.fulfill({ json: { items: [], nextCursor: null } });
        return route.fulfill({
          json: url.searchParams.has("cursor")
            ? { items: [item(2), item(3)], nextCursor: null }
            : { items: [item(1), item(2)], nextCursor: "fixture-cursor" },
        });
      }
      if (path === "/fixture-art.svg")
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1600"><rect width="900" height="1600" fill="#283322"/><text x="450" y="800" text-anchor="middle" fill="white" font-size="70">Test artwork</text></svg>',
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
                "app/legal/legal.css",
                "app/watch/short-form/discovery.css",
              ].map((p) => readFile(resolve(root, p), "utf8")),
            )
          ).join("\n"),
        });
      if (path === "/watch/short-form")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5197/watch/short-form");
    await page.getByRole("button", { name: "Load more videos" }).waitFor();
    assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 2);
    assert.equal(
      await page.locator(".shortDiscoveryCard").first().getAttribute("href"),
      "/watch/films/fixture-brand/fixture-1",
    );
    assert.equal(
      await page
        .locator(".shortDiscoveryArtwork img")
        .evaluate((el) => getComputedStyle(el).objectFit),
      "contain",
    );
    const frame = await page.locator(".shortDiscoveryArtwork").first().boundingBox();
    assert.ok(Math.abs(frame.width / frame.height - 9 / 16) < 0.01);
    await page.getByRole("button", { name: "Load more videos" }).click();
    await page.getByRole("alert").waitFor();
    assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 2);
    failMore = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await page.waitForFunction(
      () => document.querySelectorAll(".shortDiscoveryGrid li").length === 3,
    );
    assert.equal(await page.getByRole("button", { name: "Load more videos" }).count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(evidence, `discovery-${width}.png`), fullPage: true });
    await page.goto("http://127.0.0.1:5197/watch/short-form?channel=fixture-brand");
    await page.getByRole("button", { name: "Load more videos" }).waitFor();
    assert.equal(requests.at(-1).channel, "fixture-brand");
    assert.equal(
      await page.getByRole("link", { name: "Explore all channels" }).getAttribute("href"),
      "/watch/short-form",
    );
    mode = "skipped";
    await page.reload();
    await page.getByRole("status").filter({ hasText: "No videos in this batch" }).waitFor();
    assert.equal(
      await page.getByRole("heading", { name: "No published short-form videos yet" }).count(),
      0,
    );
    await page.getByRole("button", { name: "Load more videos" }).click();
    await page.waitForFunction(
      () => document.querySelectorAll(".shortDiscoveryGrid li").length === 2,
    );
    mode = "empty";
    await page.reload();
    await page.getByRole("heading", { name: "No published short-form videos yet" }).waitFor();
    assert.equal(await page.locator(".shortDiscoveryGrid li").count(), 0);
    await page.screenshot({ path: resolve(evidence, `empty-${width}.png`), fullPage: true });
    mode = "error";
    await page.reload();
    await page.getByRole("alert").waitFor();
    mode = "normal";
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("button", { name: "Load more videos" }).waitFor();
    assert.deepEqual(errors, []);
    results.push({
      width,
      pagination: true,
      dedup: true,
      loadMoreFailureRetainsItems: true,
      retry: true,
      empty: true,
      channelFilter: true,
      emptyBatchContinuation: true,
      permanentFilmLinks: true,
      portraitRatio: true,
      containedArtwork: true,
      noOverflow: true,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual short-form discovery page, global styles and footer; isolated header/age/link and explicit test API fixtures; no production requests",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ passed: true, results }));
