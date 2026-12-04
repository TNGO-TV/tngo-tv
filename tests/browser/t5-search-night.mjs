import { launchBrowser } from "../support/browser.mjs";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE ?? "playwright");
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const folder = "docs/testing/evidence/T5-E";
await mkdir(folder, { recursive: true });
const browser = await launchBrowser(chromium, { args: ["--no-sandbox"] }),
  checks = [];
try {
  for (const width of [390, 1440, 1920]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    let queries = [];
    await page.route("**/api/search?**", (route) => {
      queries.push(new URL(route.request().url()).searchParams.get("tab"));
      return route.fulfill({ json: { items: [] } });
    });
    await page.goto((process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4189") + "/search", {
      waitUntil: "networkidle",
      timeout: 120000,
    });
    await page.getByRole("heading", { name: "Search", exact: true }).waitFor();
    for (const tab of ["All", "Brands", "Films", "Stories", "Flares", "Courses", "News", "People"])
      assert.equal(await page.getByRole("button", { name: tab, exact: true }).count(), 1);
    await page.getByRole("searchbox").fill("Artemis");
    await page.getByRole("searchbox").press("Enter");
    assert.equal(
      await page
        .getByRole("button", { name: "All", exact: true })
        .evaluate((el) => el === document.activeElement),
      true,
    );
    await page.getByRole("button", { name: "Films", exact: true }).click();
    await page.waitForTimeout(300);
    assert.ok(queries.includes("films"));
    await page.getByRole("searchbox").fill("");
    await page.getByRole("button", { name: "All", exact: true }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${folder}/search-${width}.png`, fullPage: true });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    checks.push({ width, tabs: 8, keyboardSubmit: true, horizontalOverflow: false });
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(
    folder + "/browser-results.json",
    JSON.stringify(
      {
        boundary:
          "Local UI with intercepted empty API responses; publication and block gates tested against SQLite separately",
        checks,
      },
      null,
      2,
    ),
  );
}
