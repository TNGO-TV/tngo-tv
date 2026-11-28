import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
// Actual page/player, mocked eligibility and manifest; local MP4, not a provider HLS test.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/public-watch-film"),
  evidence = resolve(root, "docs/testing/evidence/BRAND-PROFILES");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/watch/films/[itemId]/page';createRoot(document.getElementById('root')).render(await Page({params:Promise.resolve({itemId:'approved-fixture'})}));`,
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
      name: "isolated-watch",
      setup(b) {
        b.onResolve({ filter: /public-watch-film$/ }, () => ({
          path: "film",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^next\/(navigation|link)$/ }, (a) => ({
          path: a.path,
          namespace: "fixture",
        }));
        b.onResolve({ filter: /site-header$|age-gate$/ }, () => ({
          path: "chrome",
          namespace: "fixture",
        }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "film"
              ? `export const getPublicWatchFilm=async()=>({id:'approved-fixture',title:'Approved fixture film',description:'A reviewed film description.',channelSlug:'fixture-brand',channelName:'Fixture brand',disclosure:'Official fixture-brand film.',artworkPath:'/brands/pof/media/pof-rifle-lakeside.webp'});`
              : a.path === "next/navigation"
                ? `export const notFound=()=>{throw Error('not found')}`
                : a.path === "chrome"
                  ? `export const SiteHeader=()=>null;export const AgeGateBoundary=()=>null;`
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
});
const results = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } }),
      page = await context.newPage(),
      errors = [];
    let requests = 0;
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.canPlayType = () => "probably";
    });
    await context.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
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
              ["app/v11.css", "app/broadcast.css"].map((p) => readFile(resolve(root, p), "utf8")),
            )
          ).join("\n"),
        });
      if (path.endsWith("/playback")) {
        requests++;
        return route.fulfill({
          status: requests === 1 ? 503 : 200,
          json: requests === 1 ? { error: "Unavailable" } : { manifestUrl: "/fixture.mp4" },
        });
      }
      if (path === "/fixture.mp4")
        return route.fulfill({
          contentType: "video/mp4",
          body: await readFile(resolve(root, "public/tngo-system-test.mp4")),
        });
      if (path === "/brands/pof/media/pof-rifle-lakeside.webp")
        return route.fulfill({
          contentType: "image/webp",
          body: await readFile(resolve(root, "public" + path)),
        });
      if (path === "/watch/films/approved-fixture")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#090b0a;color:white}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5199/watch/films/approved-fixture");
    await page.getByRole("heading", { name: "Approved fixture film", exact: true }).waitFor();
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page.locator("video").getAttribute("poster"),
      "/brands/pof/media/pof-rifle-lakeside.webp",
    );
    await page.getByRole("button", { name: "Reload video" }).click();
    await page.waitForFunction(() => document.querySelector("video").readyState >= 2);
    await page.locator("video").evaluate((v) => v.play());
    await page.waitForFunction(() => document.querySelector("video").currentTime > 0);
    assert.equal(await page.getByRole("alert").count(), 0);
    assert.equal(requests, 2);
    assert.equal(
      await page.getByRole("link", { name: "Visit official channel ↗" }).getAttribute("href"),
      "/manufacturers/fixture-brand",
    );
    assert.equal(
      await page.getByRole("link", { name: "More from Fixture brand →" }).getAttribute("href"),
      "/watch?channel=fixture-brand",
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(evidence, `watch-${width}.png`), fullPage: true });
    await page.reload();
    await page.getByRole("heading", { name: "Approved fixture film", exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector("video").readyState >= 2);
    assert.deepEqual(errors, []);
    results.push({
      width,
      permanentReload: true,
      approvedPoster: true,
      playbackRecovery: true,
      localVideoPlayed: true,
      channelLinks: true,
      noOverflow: true,
    });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "watch-browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual permanent page and CourseVideo; fixture eligibility, native branch forced, local MP4; no production or HLS provider access",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ passed: true, checks: results.length }));
