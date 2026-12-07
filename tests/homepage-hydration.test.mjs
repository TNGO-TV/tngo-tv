import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("an empty homepage preserves keyboard focus when the viewport resizes and loads no film player", async (t) => {
  const worker = await publicWorker(t);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 13; Mobile) Mobile Safari/537.36",
  });
  const scripts = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
  });
  await page.goto(new URL("/", await worker.ready).href);
  await page.getByRole("button", { name: /18 or older/ }).click();
  const search = page.locator('#home-exact a[data-home-layer="Icon/Search"]');
  await search.focus();
  await page.setViewportSize({ width: 412, height: 844 });
  await page.waitForLoadState("networkidle");
  assert.ok(await search.evaluate((element) => element === document.activeElement));
  // The homepage's 1 KB film-player wrapper may load with the page; the player itself
  // (the Watch film player, its viewer and TngoPlayer) must not load without a film.
  assert.deepEqual(
    scripts.filter((path) => /\/(?:film-viewer|tngo-player)-[^/]+\.js$/.test(path)),
    [],
  );
  assert.ok(scripts.filter((path) => /\/film-player-[^/]+\.js$/.test(path)).length <= 1);
});
