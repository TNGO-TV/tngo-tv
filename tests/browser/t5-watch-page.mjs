import { launchBrowser } from "../support/browser.mjs";
// Local empty-catalogue page layout; no live identity, provider or content acceptance.
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
const browser = await launchBrowser(chromium, { args: ["--no-sandbox"] }),
  checks = [];
const folder = "docs/testing/evidence/T5-D";
await mkdir(folder, { recursive: true });
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    await page.route("**/api/v1/watch/progress*", (r) => r.fulfill({ json: { items: [] } }));
    await page.goto(
      (process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4188") +
        "/watch" +
        (width === 1920 ? "?tv=1" : ""),
      { waitUntil: "networkidle", timeout: 120000 },
    );
    await page.getByRole("heading", { name: "Continue watching", exact: true }).waitFor();
    for (const name of ["Films", "Stories", "Flares"])
      assert.ok(await page.getByRole("heading", { name, exact: true }).count());
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.screenshot({ path: `${folder}/watch-${width}.png`, fullPage: true });
    checks.push({ width, allFourSections: true, noOverflow: true });
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(
    folder + "/watch-results.json",
    JSON.stringify(
      { boundary: "Local page with empty catalogue; progress API intercepted empty", checks },
      null,
      2,
    ),
  );
}
