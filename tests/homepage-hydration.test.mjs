import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("an empty homepage preserves keyboard focus when its frame scales and loads no film player", async (t) => {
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
  await page.waitForFunction(() => Number(document.querySelector("#home-exact").style.zoom) > 1);
  assert.ok(await search.evaluate((element) => element === document.activeElement));
  assert.deepEqual(
    scripts.filter((path) => /\/film-player-[^/]+\.js$/.test(path)),
    [],
  );
});
