import { fixtureLoggerPlugin } from "../../tests/support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/standard-brand"),
  evidence = resolve(root, "docs/testing/evidence/STANDARD-BRAND");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
const source = `import React from 'react';import{createRoot}from'react-dom/client';import Page from './app/manufacturers/[slug]/page';import Hardy from './app/manufacturers/hardy-rifles/page';import Guide from './app/brand-channel-guide/page';import{BrandChannelSwitcher}from'./app/manufacturers/brand-channel-switcher';import{getVerifiedFoundingBrandChannels}from'./lib/server/founding-brand-channels';const slug=location.pathname.split('/').pop();const channels=await getVerifiedFoundingBrandChannels();createRoot(document.getElementById('root')).render(slug==='brand-channel-guide'?<Guide/>:<><BrandChannelSwitcher channels={channels}/>{await (slug==='hardy-rifles'?Hardy():Page({params:Promise.resolve({slug})}))}</>);`;
await build({
  stdin: { contents: source, resolveDir: root, loader: "tsx" },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
  plugins: [
    fixtureLoggerPlugin,
    {
      name: "isolated-public",
      setup(b) {
        b.onResolve({ filter: /founding-brand-channels$/ }, () => ({
          path: "channels",
          namespace: "fixture",
        }));
        b.onResolve({ filter: /^next\/(navigation|link)$/ }, (a) => ({
          path: a.path,
          namespace: "fixture",
        }));
        b.onResolve({ filter: /site-header$/ }, () => ({ path: "header", namespace: "fixture" }));
        b.onLoad({ filter: /.*/, namespace: "fixture" }, (a) => ({
          loader: "tsx",
          resolveDir: root,
          contents:
            a.path === "channels"
              ? `import{launchManufacturerChannels}from'./lib/domain/manufacturer-channels';export async function getVerifiedFoundingBrandChannels(){return [...launchManufacturerChannels,...Array.from({length:26},(_,i)=>({...launchManufacturerChannels[0],slug:'fixture-brand-'+i,name:'Fixture brand '+i,channelPath:'/manufacturers/fixture-brand-'+i}))];}`
              : a.path === "next/navigation"
                ? `export const usePathname=()=>location.pathname;export const notFound=()=>{throw Error('not found')}`
                : a.path === "header"
                  ? `export const SiteHeader=()=>null;`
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
  for (const width of [320, 390, 768, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await context.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (!["GET", "HEAD"].includes(route.request().method())) return route.abort();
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
                "app/v11.css",
                "app/manufacturers/manufacturers.css",
                "app/manufacturers/[slug]/official-channel.css",
                "app/manufacturers/official-media-library.css",
                "app/broadcast.css",
                "app/brand-channel-guide/setup-guide.css",
              ].map((p) => readFile(resolve(root, p), "utf8")),
            )
          ).join("\n"),
        });
      if (path.startsWith("/api/"))
        return route.fulfill({
          json: path.endsWith("/official-media")
            ? {
                items: [],
                counts: { videos: 0, playableVideos: 0, pendingVideos: 0, images: 0 },
                channel: {},
              }
            : { links: [] },
        });
      if (/\.(png|webp|jpg|svg)$/.test(path)) {
        const file = resolve(root, "public", "." + path);
        if (!file.startsWith(resolve(root, "public") + "/")) return route.abort();
        try {
          return route.fulfill({
            body: await readFile(file),
            contentType: path.endsWith(".svg")
              ? "image/svg+xml"
              : path.endsWith(".png")
                ? "image/png"
                : path.endsWith(".webp")
                  ? "image/webp"
                  : "image/jpeg",
          });
        } catch {
          return route.abort();
        }
      }
      if (path.startsWith("/manufacturers/") || path === "/brand-channel-guide")
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:#090b0a;--site-header-height:0px}</style><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    for (const slug of ["hardy-rifles", "pof-usa", "archon-firearms", "grayboe-rifle-stocks"]) {
      await page.goto("http://127.0.0.1:5198/manufacturers/" + slug);
      await page.locator(".officialChannelPage").waitFor();
      assert.equal(await page.locator(".hardyHero,.hardyJourney").count(), 0);
      assert.equal(await page.locator(".brandChannelSelect option").count(), 31);
      assert.equal(
        await page.getByRole("combobox", { name: "Brand", exact: true }).inputValue(),
        "/manufacturers/" + slug,
      );
      assert.equal(await page.locator("h1").count(), 1);
      const missing = await page
        .locator(".officialChannelSections a,.officialActions a")
        .evaluateAll((links) =>
          links.filter((a) => !document.getElementById(a.hash.slice(1))).map((a) => a.hash),
        );
      assert.deepEqual(missing, []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (slug === "hardy-rifles") {
        assert.ok(await page.getByText(/Material relationship:/).isVisible());
        if (width === 390 || width === 1440)
          await page.screenshot({
            path: resolve(evidence, `channel-${width}.png`),
            fullPage: true,
          });
      }
      results.push({ width, slug, standardTemplate: true, anchors: true, noOverflow: true });
    }
    await page
      .getByRole("combobox", { name: "Brand", exact: true })
      .selectOption("/manufacturers/fixture-brand-25");
    await page.waitForURL("**/fixture-brand-25");
    await page.getByRole("heading", { level: 1, name: "Fixture brand 25" }).waitFor();
    await page.goto("http://127.0.0.1:5198/brand-channel-guide");
    await page.locator(".setupReference summary").waitFor();
    assert.equal(await page.locator(".setupAsset").count(), 3);
    await page.locator(".setupReference summary").click();
    assert.equal(await page.locator(".setupOptionalAsset:visible").count(), 6);
    assert.equal(await page.locator("table").count(), 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    assert.deepEqual(errors, []);
    if (width === 390)
      await page.screenshot({ path: resolve(evidence, "guide-390.png"), fullPage: true });
    results.push({ width, thirtiethBrandNavigation: true, guide: true, artworkSpecifications: 9 });
    await context.close();
  }
} finally {
  await browser.close();
  await writeFile(
    resolve(evidence, "browser.json"),
    JSON.stringify(
      {
        scope:
          "Actual shared page, Hardy wrapper, selector and guide; fixture service with 30 brands, read-only intercepted API, existing brand artwork; no production records or publication",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ checks: results.length, passed: true }));
