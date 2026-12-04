// Actual components with isolated public metadata/playback fixtures. No public media created.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd(),
  scratch = resolve(root, ".sites-runtime/brand-short-form"),
  evidence = resolve(root, "docs/testing/evidence/SHORT-FORM/public");
await mkdir(scratch, { recursive: true });
await mkdir(evidence, { recursive: true });
await build({
  stdin: {
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{ShortFormViewer}from'./app/manufacturers/short-form-viewer';import{OfficialMediaLibrary}from'./app/manufacturers/official-media-library';const id=location.pathname.split('/').pop();createRoot(document.getElementById('root')).render(<main className="watchPage">{location.pathname.startsWith('/watch/films/')?<><h1>{id}</h1><ShortFormViewer id={id} title={id} channelSlug="fixture" channelName="Fixture brand"/></>:<OfficialMediaLibrary slug="fixture" brandName="Fixture brand" disclosure="Fixture only" view={location.pathname.endsWith('library')?'library':'channel'}/>}</main>);`,
    resolveDir: root,
    loader: "tsx",
  },
  bundle: true,
  format: "esm",
  jsx: "automatic",
  outfile: resolve(scratch, "fixture.js"),
});
const css = (
  await Promise.all(
    [
      "app/globals.css",
      "app/v11.css",
      "app/broadcast.css",
      "app/manufacturers/[slug]/official-channel.css",
      "app/manufacturers/official-media-library.css",
      "app/brand-typography.css",
      "app/manufacturers/short-form.css",
    ].map((p) => readFile(resolve(root, p), "utf8")),
  )
).join("\n");
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
    env: { ...process.env, TMPDIR: scratch },
  }),
  results = [];
try {
  for (const width of [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: true }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let items = [],
      deny = false,
      playbackRequests = 0;
    const media = (id, shortForm, selectedAt) => ({
      id,
      title: id,
      description: "Fixture-only source",
      mediaKind: "video",
      orientation: shortForm ? "portrait" : "landscape",
      collection: "Official films",
      localPreviewPath: null,
      cardArtworkPath: null,
      channelSection: null,
      artworkDisclosure: null,
      playbackStatus: "ready",
      playbackKind: "stream_hls",
      playbackEndpoint: "/api/v1/official-channel-media/" + id + "/playback",
      previewPlaybackPath: null,
      watchPagePath: "/watch/films/" + id,
      shortForm,
      showOnChannel: true,
      selectedAt,
    });
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.canPlayType = () => "probably";
    });
    await context.route("**/*", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/v1/channels/fixture/official-media")
        return route.fulfill({
          json: {
            channel: { name: "Fixture brand", disclosure: "Fixture only" },
            counts: {
              videos: items.length,
              playableVideos: items.length,
              pendingVideos: 0,
              images: 0,
            },
            items,
          },
        });
      if (path.endsWith("/playback")) {
        playbackRequests++;
        return route.fulfill({
          status: deny ? 403 : 200,
          json: deny ? { message: "Unavailable" } : { manifestUrl: "/fixture.mp4" },
        });
      }
      if (path === "/brands/hardy/media/hardy-project-x-key-art.webp")
        return route.fulfill({
          contentType: "image/webp",
          body: await readFile(
            resolve(root, "public/brands/hardy/media/hardy-project-x-key-art.webp"),
          ),
        });
      if (path === "/fixture.mp4")
        return route.fulfill({
          contentType: "video/mp4",
          body: await readFile(resolve(root, "public/tngo-system-test.mp4")),
        });
      if (path === "/fixture.js")
        return route.fulfill({
          contentType: "text/javascript",
          body: await readFile(resolve(scratch, "fixture.js")),
        });
      if (path === "/style.css") return route.fulfill({ contentType: "text/css", body: css });
      if (path.startsWith("/watch/films/") || path.startsWith("/manufacturers/fixture"))
        return route.fulfill({
          contentType: "text/html",
          body: '<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><div id="root"></div><script type="module" src="/fixture.js"></script>',
        });
      return route.abort();
    });
    await page.goto("http://127.0.0.1:5198/manufacturers/fixture");
    await page.getByRole("status").filter({ hasText: "No published films" }).waitFor();
    assert.equal(await page.locator(".shortFormSection").count(), 0);
    items = [
      media("First", true, "2026-10-03"),
      media("Second", true, "2026-10-02"),
      media("Third", true, "2026-10-01"),
      { ...media("Older", true, "2026-09-01"), showOnChannel: false },
      media("Long-film", false, "2026-10-01"),
    ];
    items[0].cardArtworkPath = "/brands/hardy/media/hardy-project-x-key-art.webp";
    items.push(items[0]);
    await page.reload();
    await page.locator(".shortFormCard").first().waitFor();
    assert.equal(await page.locator(".shortFormCard").count(), 3);
    assert.equal(await page.locator(".shortFormCardVisual img").count(), 1);
    assert.equal(await page.locator(".shortFormTitleCanvas").count(), 2);
    assert.equal(
      await page
        .locator(".shortFormCardVisual img")
        .evaluate((image) => getComputedStyle(image).objectFit),
      "contain",
    );
    assert.equal(await page.locator("video").count(), 0);
    assert.equal(playbackRequests, 0);
    assert.equal(await page.locator(".officialVideoGrid article").count(), 1);
    await page.screenshot({ path: resolve(evidence, `channel-${width}.png`), fullPage: true });
    await page.goto("http://127.0.0.1:5198/manufacturers/fixture/library");
    await page.locator(".shortFormCard").first().waitFor();
    assert.equal(await page.locator(".shortFormCard").count(), 4);
    await page.getByLabel("Search films").fill("Older");
    assert.equal(await page.locator(".shortFormCard").count(), 1);
    assert.equal(await page.getByText("No matching films.", { exact: true }).count(), 0);
    await page.getByRole("link", { name: "Older", exact: true }).click();
    await page.waitForURL("**/watch/films/Older");
    await page.getByText("4 of 4", { exact: true }).waitFor();
    assert.equal(await page.locator("video").count(), 1);
    await page.getByRole("link", { name: "Previous video: Third" }).focus();
    await page.keyboard.press("ArrowUp");
    await page.waitForURL("**/watch/films/Third");
    await page.getByText("3 of 4", { exact: true }).waitFor();
    await page
      .locator(".shortFormStage")
      .dispatchEvent("touchstart", { touches: [{ identifier: 1, clientX: 150, clientY: 200 }] });
    await page.locator(".shortFormStage").dispatchEvent("touchend", {
      changedTouches: [{ identifier: 1, clientX: 150, clientY: 90 }],
    });
    await page.waitForURL("**/watch/films/Older");
    await page.getByText("4 of 4", { exact: true }).waitFor();
    assert.equal(await page.locator("video").count(), 1);
    await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
    assert.equal(await page.locator("video").getAttribute("controls"), "");
    assert.equal(
      await page.locator("video").evaluate((v) => getComputedStyle(v).aspectRatio),
      "9 / 16",
    );
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: resolve(evidence, `viewer-${width}.png`), fullPage: true });
    deny = true;
    await page.reload();
    await page.getByRole("alert").waitFor();
    deny = false;
    await page.getByRole("button", { name: "Reload video" }).click();
    await page.waitForFunction(() => document.querySelector("video")?.readyState >= 2);
    assert.equal(await page.getByRole("alert").count(), 0);
    assert.deepEqual(errors, []);
    results.push({
      width,
      emptyRailHidden: true,
      threeSelectedOnly: true,
      olderRetainedInLibrary: true,
      noPreloadedPlayers: true,
      noDuplicateCards: true,
      approvedArtworkContained: true,
      titleFallbackWithoutFakeThumbnail: true,
      separateLongFormShelf: true,
      librarySearch: true,
      permanentUrls: true,
      keyboardNavigation: true,
      touchNavigation: true,
      singlePlayer: true,
      nativeControls: true,
      portraitAspect: true,
      deniedPlaybackRetry: true,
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
          "Actual public components and CSS with intercepted metadata/playback APIs and real local system-test video. Fixture is not brand media; no live identity, provider HLS or publication asserted.",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(JSON.stringify({ passed: true, results }));
