import { launchBrowser } from "../support/browser.mjs";
import { chromium } from "../../.sites-runtime/browser/node_modules/playwright/index.mjs";
import { writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const browser = await launchBrowser(chromium, {
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : width === 1440 ? 900 : 1080 },
    });
    const errors = [],
      requests = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (r.url().includes("/api/")) requests.push(r.url());
    });
    await page.goto("http://127.0.0.1:4313", { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    const root = page.locator("#shop-root");
    assert.equal(await root.locator("h1").innerText(), "Merchandise");
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    const geometry = await root.evaluate((n) => ({
      height: n.getBoundingClientRect().height,
      inputs: [...n.querySelectorAll(".shopProductForm input:not([hidden]),.shopImagePicker")].map(
        (x) => ({
          width: x.getBoundingClientRect().width,
          height: x.getBoundingClientRect().height,
        }),
      ),
      save: n.querySelector(".shopProductForm>.shopButton").getBoundingClientRect().y,
      row: n.querySelector(".shopRows>.shopRow").getBoundingClientRect().y,
    }));
    assert.ok(
      Math.abs(geometry.height - (width === 390 ? 1376 : 1337)) <= 1,
      JSON.stringify(geometry),
    );
    assert.ok(geometry.inputs.every((n) => n.width === 350 && n.height === 48));
    assert.ok(Math.abs(geometry.save - (width === 390 ? 726 : 763)) <= 1);
    assert.ok(Math.abs(geometry.row - (width === 390 ? 796 : 833)) <= 1);
    await root.screenshot({
      path: `docs/testing/evidence/BUILDER-A-SHOP/studio-merchandise-${width}.png`,
    });
    for (const tab of ["Products", "Orders", "Refunds", "Credits"]) {
      await page.getByRole("tab", { name: tab, exact: true }).click();
      assert.equal(await root.locator(".shopRow").count(), 3);
      assert.equal(
        await page.getByRole("tab", { name: tab, exact: true }).getAttribute("aria-selected"),
        "true",
      );
    }
    await page.keyboard.press("ArrowDown");
    assert.equal(
      await page.evaluate(() => document.activeElement.hasAttribute("data-tv-focus")),
      true,
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    results.push({
      width,
      source:
        "actual MerchandiseView and parent styles in isolated browser harness; unauthorized, empty",
      geometry,
      pageErrors: errors,
      accountRequests: requests,
    });
    await page.close();
  }
} finally {
  await browser.close();
}
await writeFile(
  "docs/testing/evidence/BUILDER-A-SHOP/studio-browser-results.json",
  JSON.stringify(results, null, 2) + "\n",
);
console.log(JSON.stringify(results));
