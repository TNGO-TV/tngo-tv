import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("the first Watch document shows its page without a client reveal", async (t) => {
  const worker = await publicWorker(t);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 13; Mobile) Mobile Safari/537.36",
  });
  const response = await page.goto(new URL("/watch", await worker.ready).href);
  assert.equal(response.status(), 200);
  const main = page.locator("main.wxMain");
  assert.ok(await main.isVisible());
  assert.equal(await main.evaluate((node) => Boolean(node.closest("[hidden]"))), false);
  assert.equal(await page.locator("[data-figma-route]").count(), 0);
  assert.ok(await page.getByRole("dialog").isVisible());
});
