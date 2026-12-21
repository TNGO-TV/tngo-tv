// TngoPlayer in a real browser with TNGO's media fixture packaged as HLS. No external services.
// Run with: node tests/browser/tngo-player.mjs [screenshot-dir]
import assert from "node:assert/strict";
import { readFile, readdir, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { launchMediaBrowser } from "../support/browser.mjs";
import { load } from "../helpers/studios-fixture.mjs";

const { applySecurityHeaders } = await load("worker/security-headers.ts");
const responseHeaders = new Headers();
applySecurityHeaders(responseHeaders, new Request("https://fixture.test/"));

const shots = process.argv[2];
const fixture = new URL("../fixtures/broadcast-playback/", import.meta.url);
const segments = new Map();
for (const name of await readdir(fixture)) {
  segments.set(name, await readFile(new URL(name, fixture)));
}
// A live playlist: the same segments without an end marker.
const vod = segments.get("fixture.m3u8").toString();
segments.set(
  "live.m3u8",
  Buffer.from(vod.replace("#EXT-X-PLAYLIST-TYPE:VOD\n", "").replace("#EXT-X-ENDLIST\n", "")),
);

const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    loader: "tsx",
    contents: `
    import { createRoot } from "react-dom/client";
    import { FilmPlayer } from "./app/watch/film-player";
    import { TngoPlayer } from "./app/player/tngo-player";
    import { FilmViewerProvider } from "./app/watch/film-viewer";
    const mode = new URL(location.href).searchParams.get("mode") ?? "film";
    createRoot(document.querySelector("main")).render(mode === "film"
      ? <FilmViewerProvider signedIn><FilmPlayer title="Test film" endpoint="/fixture/playback"
          poster="/fixture/poster.png" progressEndpoint="/api/v1/watch/progress?film=f" /></FilmViewerProvider>
      : <TngoPlayer mode={mode} title="Test live" endpoint="/fixture/live"
          heartbeatEndpoint="/fixture/live-heartbeat" />);
  `,
  },
  outdir: "out",
  write: false,
  bundle: true,
  splitting: true,
  format: "esm",
  jsx: "automatic",
  loader: { ".png": "dataurl" },
  external: ["/fonts/*", "/branding/*"],
  define: { "process.env": "{}", "process.env.NODE_ENV": '"production"' },
});
const files = new Map(bundle.outputFiles.map((file) => [file.path.split("/out/")[1], file.text]));
const css = [...files]
  .filter(([name]) => name.endsWith(".css"))
  .map(([, text]) => text)
  .join("\n");
const theme = await readFile("app/globals.css", "utf8");
const poster = await readFile(new URL("../../public/branding/tngo-icon.png", import.meta.url));

// A signed Mux manifest URL shape; the fixture token is never verified in the browser.
const mux = (playbackId) => `https://stream.mux.com/${playbackId}.m3u8?token=fixture.signed.token`;
const browser = await launchMediaBrowser(chromium);
if (shots) await mkdir(shots, { recursive: true });
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({
      viewport: { width, height: 960 },
      hasTouch: width === 390,
    });
    const errors = [];
    const beats = [];
    let sawFilmBeacon = false;
    await page.route("https://*.litix.io/**", async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        assert.equal(new URL(request.url()).origin, "https://inferred.litix.io");
        if (request.postData()?.includes("FixtureFilm0001")) sawFilmBeacon = true;
      }
      return route.fulfill({
        status: 204,
        headers: { "access-control-allow-origin": "*" },
      });
    });
    page.on("pageerror", (error) => errors.push(error.message));
    // Signed Mux playback, answered from the local HLS fixture. Segment URIs are relative.
    await page.route("https://stream.mux.com/**", async (route) => {
      const name = new URL(route.request().url()).pathname.slice(1);
      const file =
        name === "FixtureFilm0001.m3u8"
          ? "fixture.m3u8"
          : name === "FixtureLive0001.m3u8"
            ? "live.m3u8"
            : name;
      if (!segments.has(file)) return route.fulfill({ status: 404 });
      return route.fulfill({
        contentType: file.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t",
        headers: { "access-control-allow-origin": "*" },
        body: segments.get(file),
      });
    });
    await page.route("https://fixture.test/**", async (route) => {
      const url = new URL(route.request().url());
      const path = url.pathname;
      if (path === "/")
        return route.fulfill({
          contentType: "text/html",
          headers: { "content-security-policy": responseHeaders.get("content-security-policy") },
          body: `<!doctype html><html><head><link rel="stylesheet" href="/out/test-styles.css"></head>
            <body><main></main><script type="module" src="/out/stdin.js"></script></body></html>`,
        });
      if (path === "/out/test-styles.css")
        return route.fulfill({
          contentType: "text/css",
          body: `${theme}\n${css}\nmain{max-width:960px;margin:24px auto;padding:0 16px}\n`,
        });
      if (path.startsWith("/out/"))
        return route.fulfill({ contentType: "text/javascript", body: files.get(path.slice(5)) });
      if (path === "/fixture/poster.png")
        return route.fulfill({ contentType: "image/png", body: poster });
      if (path === "/branding/tngo-icon.png") return route.fulfill({ status: 204 });
      if (path === "/fixture/playback")
        return route.fulfill({ json: { manifestUrl: mux("FixtureFilm0001") } });
      if (path === "/fixture/live")
        return route.fulfill({ json: { manifestUrl: mux("FixtureLive0001") } });
      if (path === "/api/v1/watch/progress" || path === "/fixture/live-heartbeat") {
        if (route.request().method() === "GET") return route.fulfill({ json: { positionMs: 0 } });
        beats.push({ path, ...route.request().postDataJSON() });
        return route.fulfill({ json: { ok: true } });
      }
      return route.fulfill({ status: 404 });
    });

    await page.goto("https://fixture.test/");
    // Before Play: poster and Play only; no manifest and no player engine requested.
    const requests = [];
    page.on("request", (request) => requests.push(new URL(request.url()).pathname));
    await page.getByRole("button", { name: "Play", exact: true }).waitFor();
    assert.equal(await page.locator("video").count(), 0);
    if (shots) await page.screenshot({ path: join(shots, `film-idle-${width}.png`) });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const video = page.locator("video");
    await video.waitFor();
    await page.waitForFunction(
      () => (document.querySelector("video")?.currentTime ?? 0) > 2.5,
      null,
      {
        timeout: 20000,
      },
    );
    assert.ok(requests.includes("/FixtureFilm0001.m3u8"), "the manifest loads only after Play");
    // Video.js skin controls are present and labelled.
    await page.locator(".tngoPlayer").hover();
    assert.ok(await page.getByRole("button", { name: /pause/i }).first().isVisible());
    assert.ok(await page.getByRole("button", { name: /mute/i }).first().isVisible());
    assert.ok(
      await page
        .getByRole("button", { name: /full ?screen/i })
        .first()
        .isVisible(),
    );
    assert.ok(await page.getByRole("slider", { name: /seek/i }).first().isVisible());
    if (shots) await page.screenshot({ path: join(shots, `film-playing-${width}.png`) });
    // Pause sends a watch-time heartbeat with the measured play time.
    await video.evaluate((v) => v.pause());
    await page.waitForFunction(() => document.querySelector("video").paused);
    await page.waitForTimeout(300);
    const film = beats.filter((beat) => beat.path === "/api/v1/watch/progress");
    assert.ok(film.length >= 2, "opening heartbeat and pause heartbeat");
    assert.equal(film[0].watchedMs, 0);
    assert.match(film[0].session, /^[0-9a-f]{32}$/);
    const last = film.at(-1);
    assert.equal(last.session, film[0].session);
    assert.ok(last.watchedMs > 1500 && last.watchedMs < 6000, `watchedMs ${last.watchedMs}`);
    assert.ok(last.positionMs > 2500);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false, "no horizontal overflow");

    // Closing the film flushes pending quality events to the collector.
    // Live mode uses the live skin: no timeline, a live indicator.
    await page.goto("https://fixture.test/?mode=live");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(
      () => (document.querySelector("video")?.currentTime ?? 0) > 0.5,
      null,
      {
        timeout: 20000,
      },
    );
    await page.locator(".tngoPlayer").hover();
    assert.equal(await page.getByRole("slider", { name: /seek/i }).count(), 0);
    assert.ok(await page.getByRole("button", { name: /live/i }).first().isVisible());
    if (shots) await page.screenshot({ path: join(shots, `live-${width}.png`) });
    assert.ok(sawFilmBeacon, "signed film playback must reach Mux Data under the Worker CSP");
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`ok ${width}: film plays, controls labelled, heartbeats verified, live skin`);
  }
} finally {
  await browser.close();
}
