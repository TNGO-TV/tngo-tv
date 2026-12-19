// Run after build. This verifies real document output and hydrated link navigation.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

const cleanups = [];
const worker = await publicWorker({ after: (cleanup) => cleanups.push(cleanup) });
const browser = await launchBrowser(chromium);
const origin = (await worker.ready).origin;
const directory = "tests/broadcast-evidence/after";
const report = [];
await mkdir(directory, { recursive: true });
try {
  for (const width of [390, 1440, 1920]) {
    const viewport = { width, height: width === 390 ? 844 : 900 };
    const documentContext = await browser.newContext({ javaScriptEnabled: false, viewport });
    await documentContext.addCookies([{ name: "tngo_age", value: "1", url: origin }]);
    const documentPage = await documentContext.newPage();
    assert.equal((await documentPage.goto(origin + "/watch")).status(), 200);
    assert.equal(await documentPage.locator("main.wxMain").isVisible(), true);
    assert.equal(
      await documentPage
        .locator("main.wxMain")
        .evaluate((main) => Boolean(main.closest("[hidden]"))),
      false,
    );
    assert.equal(
      await documentPage.locator('[hidden][id^="S:"]').count(),
      0,
      "No React hidden segments in the Watch document",
    );
    await documentPage.screenshot({ path: `${directory}/watch-first-paint-${width}.png` });
    await documentContext.close();

    const context = await browser.newContext({ viewport });
    await context.addCookies([{ name: "tngo_age", value: "1", url: origin }]);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(origin + "/watch", { waitUntil: "networkidle" });
    await page.evaluate(() => {
      window.broadcastNavigationMarker = "retained";
    });
    const header = page.locator("header.tngoHeader");
    async function followWatchLink(label) {
      if (width === 390) await header.getByRole("button", { name: "Menu", exact: true }).click();
      await header.getByRole("button", { name: "Watch", exact: true }).click();
      await header
        .getByRole("link", { name: label, exact: true })
        .filter({ visible: true })
        .click();
    }
    await followWatchLink("Brand Channels");
    await page.waitForURL(origin + "/brands");
    await followWatchLink("Feature Originals");
    await page.waitForURL(origin + "/watch");
    await page.locator("main.wxMain").waitFor({ state: "visible" });
    assert.equal(
      await page.evaluate(() => window.broadcastNavigationMarker),
      "retained",
      "Client navigation preserves the document",
    );
    assert.deepEqual(errors, [], "Hydration and client navigation have no page errors");
    report.push({
      width,
      documentStatus: 200,
      withoutJavaScript: "visible",
      hiddenSegments: 0,
      hydratedRoundTrip: "pass",
    });
    await context.close();
  }
} finally {
  await writeFile(
    `${directory}/watch-document-report.json`,
    JSON.stringify(report, null, 2) + "\n",
  );
  await browser.close();
  for (const cleanup of cleanups) await cleanup();
}
console.log(JSON.stringify(report, null, 2));
