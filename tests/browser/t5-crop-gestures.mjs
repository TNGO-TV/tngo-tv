import { launchBrowser } from "../support/browser.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const folder = "docs/testing/evidence/T5-C";
await mkdir(folder, { recursive: true });
const browser = await launchBrowser(chromium, { args: ["--no-sandbox"] }),
  checks = [];
try {
  const context = await browser.newContext({
      viewport: { width: 390, height: 900 },
      hasTouch: true,
    }),
    page = await context.newPage();
  await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
  await page.route("**/api/social/**", (route) =>
    route.fulfill({
      json: { profile: { id: "viewer", name: "", type: "viewer", onboarded: 1 }, channels: [] },
    }),
  );
  await page.goto((process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4187") + "/social/create", {
    waitUntil: "networkidle",
    timeout: 120000,
  });
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 600;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#303630";
    ctx.fillRect(0, 0, 800, 600);
    return c.toDataURL("image/png").split(",")[1];
  });
  const chooserPromise = page.waitForEvent("filechooser");
  await page.locator(".socialCrop").focus();
  await page.keyboard.press("Enter");
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "crop.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await page.locator(".socialCrop>img").waitFor();
  await page.locator(".socialCrop").scrollIntoViewIfNeeded();
  const box = await page.locator(".socialCrop").boundingBox(),
    cx = box.x + box.width / 2,
    cy = box.y + box.height / 2,
    initial = await page.locator(".socialCrop>img").evaluate((el) => parseFloat(el.style.width)),
    session = await context.newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: cx - 40, y: cy - 60 },
      { x: cx + 40, y: cy + 60 },
    ],
  });
  await session.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: cx - 60, y: cy - 90 },
      { x: cx + 60, y: cy + 90 },
    ],
  });
  await page.waitForTimeout(100);
  const pinched = await page
    .locator(".socialCrop>img")
    .evaluate((el) => parseFloat(el.style.width));
  assert.ok(Math.abs(pinched / initial - 1.5) < 0.02, `pinch scale ${pinched / initial}`);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.waitForTimeout(200);
  const resized = await page.locator(".socialCrop").boundingBox(),
    imageWidth = await page.locator(".socialCrop>img").evaluate((el) => parseFloat(el.style.width));
  assert.ok(Math.abs(imageWidth / resized.width - pinched / box.width) < 0.02);
  checks.push(
    "Enter opens the real image chooser",
    "real two-finger pinch reaches 1.5x without dropped pointer updates",
    "phone-to-desktop resize preserves normalized crop",
  );
  await context.close();
} finally {
  await browser.close();
  await writeFile(
    folder + "/gesture-results.json",
    JSON.stringify({ passed: checks.length === 3, checks }, null, 2),
  );
}
