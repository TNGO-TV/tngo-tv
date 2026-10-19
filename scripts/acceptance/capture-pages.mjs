// Read-only: full-page screenshots of live tngo.tv pages (desktop 1440 and phone 390)
// as the factual starting point for the Figma page designs.
import { chromium } from "playwright";
const SITE = "https://tngo.tv";
const PAGES = { "brand-hardy": "/brands/hardy-rifles", "brand-pof": "/brands/pof-usa", "watch-hardy": "/watch?channel=hardy-rifles",
  "creators": "/creators", "creator-sign-up": "/creators/sign-up", "creator-onboarding": "/creators/onboarding", "academy": "/academy", "academy-firearms-101": "/academy/firearms-101",
  "brand-guide": "/brand-channel-guide", "home": "/" };
const browser = await chromium.launch({ channel: "chrome" });
const out = {};
for (const [name, path] of Object.entries(PAGES)) for (const [label, width] of [["desktop", 1440], ["phone", 390]]) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
  const r = await page.goto(SITE + path, { waitUntil: "networkidle", timeout: 60000 }).catch(() => null);
  await page.evaluate(() => { try { localStorage.setItem("tngo-age-confirmed", "1"); } catch {} document.querySelectorAll("dialog.age").forEach(d => d.remove()); });
  await page.waitForTimeout(1500);
  const height = await page.evaluate(() => Math.min(document.documentElement.scrollHeight, 9000));
  await page.setViewportSize({ width, height }); await page.waitForTimeout(800);
  await page.screenshot({ path: `capture/${name}-${label}.jpg`, type: "jpeg", quality: 72 });
  out[`${name}-${label}`] = { status: r?.status(), height };
  await page.close();
}
await browser.close();
console.log("CAPTURE " + JSON.stringify(out));
