import { launchBrowser } from "../support/browser.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const folder = "docs/testing/evidence/T5-C";
await mkdir(folder, { recursive: true });
const browser = await launchBrowser(chromium, { args: ["--no-sandbox"] }),
  checks = [];
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    await page.route("**/api/social/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      return route.fulfill({
        json: path.endsWith("/me")
          ? { profile: { id: "viewer", type: "viewer", name: "", onboarded: 1 } }
          : {
              flare: {
                id: "flare",
                profile_id: "viewer",
                name: "",
                created_at: "2026-10-27T00:00:00.000Z",
                images: [],
                caption: "",
                status: "published",
                hit: 0,
                miss: 0,
                flip: 0,
              },
            },
      });
    });
    await page.goto(
      (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4187") + "/social/flares/flare",
      { waitUntil: "networkidle", timeout: 120000 },
    );
    const trigger = page.getByRole("button", { name: "Flip", exact: true });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Flip", exact: true });
    await dialog.waitFor();
    await page.screenshot({ path: `${folder}/flip-${width}.png`, fullPage: true });
    const box = await dialog.boundingBox();
    if (width === 390) assert.ok(Math.abs(box.y + box.height - 900) < 2);
    await page.getByRole("button", { name: "Flip to my feed", exact: true }).focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(
      await page
        .getByRole("button", { name: "Copy link", exact: true })
        .evaluate((el) => el === document.activeElement),
      true,
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);
    await trigger.click();
    await dialog.waitFor();
    await page.keyboard.press("Backspace");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await trigger.evaluate((el) => el === document.activeElement), true);
    checks.push({
      width,
      backRestoresFocus: true,
      phoneBottomSheet: width === 390,
      remoteArrows: true,
      escapeRestoresFocus: true,
    });
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(folder + "/flip-results.json", JSON.stringify(checks, null, 2));
}
