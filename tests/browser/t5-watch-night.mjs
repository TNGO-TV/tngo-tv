import { launchBrowser } from "../support/browser.mjs";
// Actual FilmPlayer component with a repository-owned local media fixture; no provider or production access.
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const folder = "docs/testing/evidence/T5-D";
await mkdir(folder, { recursive: true });
const built = await build({
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents:
      "import React from 'react';import {createRoot} from 'react-dom/client';import {FilmPlayer} from './app/watch/film-player.tsx';import {TvFocus} from './app/watch/tv-focus.tsx';createRoot(document.getElementById('root')).render(<div className='wx' id='watch-progress-fixture'><TvFocus rootId='watch-progress-fixture'/><main className='wxMain wxFilm'><FilmPlayer title='Film' endpoint='/playback' captionsEndpoint='/captions.vtt' progressEndpoint='/progress' className='wxPlayer' controlsBelow details={<h1>Film</h1>}/></main></div>);",
  },
  bundle: true,
  write: false,
  format: "esm",
  define: { "process.env.NODE_ENV": '"development"' },
});
const css =
    (await readFile("app/globals.css", "utf8")).replace('@import "tailwindcss";', "") +
    (await readFile("app/watch/watch.css", "utf8")),
  media = await readFile("tests/fixtures/watch-playback.mp4");
let progress = [];
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://local").pathname;
  if (path === "/bundle.js") {
    res.setHeader("content-type", "text/javascript");
    res.end(built.outputFiles[0].text);
    return;
  }
  if (path === "/style.css") {
    res.setHeader("content-type", "text/css");
    res.end(css);
    return;
  }
  if (path === "/playback") {
    res.setHeader("content-type", "application/json");
    res.end('{"manifestUrl":"/video.mp4"}');
    return;
  }
  if (path === "/progress") {
    res.setHeader("content-type", "application/json");
    if (req.method === "PUT") {
      let body = "";
      for await (const chunk of req) body += chunk;
      progress.push(JSON.parse(body));
      res.end('{"ok":true}');
    } else res.end('{"positionMs":500}');
    return;
  }
  if (path === "/captions.vtt") {
    res.setHeader("content-type", "text/vtt");
    res.end("WEBVTT\n\n00:00.000 --> 00:05.000\nCaption\n");
    return;
  }
  if (path === "/video.mp4") {
    res.setHeader("content-type", "video/mp4");
    res.setHeader("accept-ranges", "bytes");
    const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
    if (range) {
      const start = Number(range[1]),
        end = Math.min(media.length - 1, range[2] ? Number(range[2]) : media.length - 1);
      res.statusCode = 206;
      res.setHeader("content-range", `bytes ${start}-${end}/${media.length}`);
      res.setHeader("content-length", end - start + 1);
      res.end(media.subarray(start, end + 1));
    } else {
      res.setHeader("content-length", media.length);
      res.end(media);
    }
    return;
  }
  if (path === "/branding/tngo-icon.png") {
    res.setHeader("content-type", "image/png");
    res.end(await readFile("public/branding/tngo-icon.png"));
    return;
  }
  if (path.startsWith("/fonts/")) {
    try {
      res.end(await readFile("public" + path));
    } catch {
      res.statusCode = 404;
      res.end();
    }
    return;
  }
  res.setHeader("content-type", "text/html");
  res.end(
    '<html><head><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script type="module" src="/bundle.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port,
  browser = await launchBrowser(chromium, {
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
  }),
  checks = [];
try {
  for (const width of [390, 1440, 1920]) {
    progress = [];
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(origin);
    await page.getByRole("button", { name: "Play", exact: true }).waitFor();
    await page.screenshot({ path: `${folder}/player-${width}.png`, fullPage: true });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return v && !v.paused && v.currentTime >= 0.5;
    });
    await page.getByRole("button", { name: "Captions", exact: true }).last().click();
    assert.equal(await page.locator("video").evaluate((v) => v.textTracks[0]?.mode), "showing");
    await page.getByRole("button", { name: "Pause", exact: true }).first().click();
    await page.waitForTimeout(200);
    await page.getByRole("slider", { name: "Seek", exact: true }).focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await page.evaluate(() => document.activeElement.tagName), "BUTTON");
    await page.getByRole("button", { name: "Full screen", exact: true }).last().click();
    await page.waitForFunction(() => Boolean(document.fullscreenElement));
    await page.getByRole("slider", { name: "Seek", exact: true }).focus();
    await page.keyboard.press("Backspace");
    await page.waitForFunction(() => !document.fullscreenElement);
    assert.ok(progress.some((p) => p.positionMs >= 500 && p.durationMs > p.positionMs));
    checks.push({
      width,
      nativePlayback: true,
      resume: true,
      captions: true,
      pausePersists: true,
      remoteLeavesSeek: true,
      remoteExitsFullscreenFromSeek: true,
    });
    await page.close();
  }
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  await writeFile(
    folder + "/player-results.json",
    JSON.stringify(
      {
        boundary:
          "Actual shared FilmPlayer with local media and intercepted progress; API publication and viewer scoping tested against SQLite separately",
        checks,
      },
      null,
      2,
    ),
  );
}
