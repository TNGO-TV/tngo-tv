import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { launchBrowser } from "./support/browser.mjs";
import { publicWorker } from "./helpers/public-worker.mjs";

test("the Academy's card row has no scroll bar and moves by drag, arrow and keyboard", async (t) => {
  const worker = await publicWorker(t);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1821, height: 875 } });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const url = await worker.ready;
  await page.context().addCookies([{ name: "tngo_age", value: "1", url: String(url) }]);
  await page.goto(new URL("/academy", url).href, { waitUntil: "networkidle" });
  const row = page.getByRole("list", { name: "Academy channels" });
  await row.scrollIntoViewIfNeeded();
  const left = () => row.evaluate((el) => el.scrollLeft);
  const bars = await row.evaluate((el) => ({
    style: getComputedStyle(el).scrollbarWidth,
    height: el.offsetHeight - el.clientHeight,
    page: document.documentElement.scrollWidth - innerWidth,
  }));
  assert.equal(bars.style, "none");
  assert.equal(bars.height, 0);
  assert.ok(bars.page <= 0, "the page itself does not scroll sideways");

  const box = await row.boundingBox();
  await page.mouse.move(box.x + 700, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 100, { steps: 6 });
  await page.mouse.up();
  assert.ok((await left()) > 200, "dragging moves the row");
  assert.equal(new URL(page.url()).pathname, "/academy", "a drag does not open a card");

  await row.evaluate((el) => el.scrollTo(0, 0));
  await page.getByRole("button", { name: "Next: Academy channels" }).click();
  await page.waitForFunction((el) => el.scrollLeft > 200, await row.elementHandle());
  for (let card = 0; card < 5; card++) await page.keyboard.press("Tab");
  await page.waitForFunction(() => {
    const card = document.activeElement.getBoundingClientRect();
    return card.left >= 0 && card.right <= innerWidth;
  });
  await page.keyboard.press("Enter");
  await page.waitForURL("**/academy/advanced-skills");
});
