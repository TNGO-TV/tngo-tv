import { launchBrowser } from "../support/browser.mjs";
// Browser behavior fixture uses the actual TvFocus component and Watch focus styles.
import { build } from "esbuild";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const folder = "docs/testing/evidence/T5-F";
await mkdir(folder, { recursive: true });
const built = await build({
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents:
      "import React from 'react';import {createRoot} from 'react-dom/client';import {TvFocus} from './app/watch/tv-focus.tsx';createRoot(document.getElementById('react-root')).render(<TvFocus rootId='fixture'/>);window.activations=0;document.getElementById('film-2').addEventListener('click',()=>window.activations++);",
  },
  bundle: true,
  write: false,
  format: "esm",
  define: { "process.env.NODE_ENV": '"development"' },
});
const css =
  (await readFile("app/globals.css", "utf8")).replace('@import "tailwindcss";', "") +
  (await readFile("app/watch/watch.css", "utf8"));
const fixture =
  '<div class="wx wxTv" id="fixture"><button style="display:none" data-tv-focus>Hidden first</button><button id="logo" style="position:absolute;left:120px;top:20px" data-tv-focus>Home</button><nav data-tv-zone="rail"><button id="rail" style="position:absolute;left:120px;top:190px" data-tv-focus>Watch</button></nav><main data-tv-zone="page"><button id="film-1" style="position:absolute;left:120px;top:120px" data-tv-focus>Film 1</button><button style="display:none" data-tv-focus>Hidden</button><button style="position:absolute;left:220px;top:120px" data-tv-focus disabled>Disabled</button><button id="film-2" style="position:absolute;left:320px;top:120px" data-tv-focus>Film 2</button><button id="film-3" style="position:absolute;left:120px;top:260px" data-tv-focus>Film 3</button><input id="query" aria-label="Search" style="position:absolute;left:320px;top:260px" data-tv-focus></main></div><div id="react-root"></div>';
const server = createServer((req, res) => {
  if (req.url === "/bundle.js") {
    res.setHeader("content-type", "text/javascript");
    res.end(built.outputFiles[0].text);
    return;
  }
  if (req.url === "/style.css") {
    res.setHeader("content-type", "text/css");
    res.end(css + "\n#fixture button{width:140px;height:60px}");
    return;
  }
  res.setHeader("content-type", "text/html");
  res.end(
    req.url === "/start"
      ? "<p>Start</p>"
      : '<html><head><link rel="stylesheet" href="/style.css"></head><body>' +
          fixture +
          '<script type="module" src="/bundle.js"></script></body></html>',
  );
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = "http://127.0.0.1:" + server.address().port,
  browser = await launchBrowser(chromium, { args: ["--no-sandbox"] }),
  results = [];
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(origin + "/start");
  await page.goto(origin + "/fixture");
  await page.waitForFunction(() => window.activations === 0);
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator("#logo").evaluate((el) => el === document.activeElement), true);
  await page.locator("#film-1").focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("#film-2").evaluate((el) => el === document.activeElement), true);
  assert.ok(
    await page
      .locator("#film-2")
      .evaluate((el) => parseFloat(getComputedStyle(el).outlineWidth) >= 4),
  );
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => window.activations), 1);
  await page.locator("#film-1").focus();
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator("#film-3").evaluate((el) => el === document.activeElement), true);
  await page.locator("#query").focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.locator("#query").evaluate((el) => el === document.activeElement), true);
  await page.locator("#film-1").focus();
  await page.keyboard.press("Backspace");
  await page.waitForURL(origin + "/start");
  results.push(
    "initial focus",
    "hidden/disabled excluded",
    "nearest directional target",
    "visible Watch focus ring",
    "native Enter activation",
    "vertical zone isolation",
    "text input arrows retained",
    "Back returns through history",
  );
} finally {
  await browser.close();
  await new Promise((r) => server.close(r));
  await writeFile(
    folder + "/tv-results.json",
    JSON.stringify(
      {
        passed: results.length === 8,
        checks: results,
        boundary:
          "Actual TvFocus component and Watch CSS in an isolated browser fixture; no live media",
      },
      null,
      2,
    ),
  );
}
