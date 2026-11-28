// Local browser regression for Plus Jakarta Sans and the reported age-gate overlap.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
const { chromium } = await import(process.env.TNGO_PLAYWRIGHT_MODULE || "playwright");
const origin = process.argv[2] || "http://127.0.0.1:5173";
assert.ok(["localhost", "127.0.0.1"].includes(new URL(origin).hostname), "Use a local preview");
const output = process.argv[3] || "/tmp/tngo-typography";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const results = [];
try {
  for (const [width, zoom] of [
    [360, 1],
    [600, 1],
    [1440, 1],
    [1440, 2],
  ]) {
    const page = await browser.newPage({
      viewport: { width: width / zoom, height: 1000 / zoom },
      deviceScaleFactor: zoom,
    });
    await page.route("**/*", (r) =>
      ["GET", "HEAD"].includes(r.request().method()) ? r.continue() : r.abort(),
    );
    for (const route of [
      "/",
      "/watch",
      "/academy",
      "/academy/upcoming/firearms-101",
      "/creators",
      "/shooting-sports",
      "/manufacturers",
      "/manufacturers/hardy-rifles",
    ]) {
      const response = await page.goto(origin + route);
      assert.equal(response.status(), 200, route);
      await page.evaluate(() => document.fonts.ready);
      assert.ok(
        await page.evaluate(async () => {
          const faces = await Promise.all([
            document.fonts.load('400 16px "Plus Jakarta Sans"'),
            document.fonts.load('700 32px "Plus Jakarta Sans"'),
          ]);
          return faces.every(
            (group) => group.length > 0 && group.every((face) => face.status === "loaded"),
          );
        }),
      );
      const audit = await page.evaluate(() => {
        const text = [...document.querySelectorAll("body *")].filter(
          (el) =>
            el.getClientRects().length &&
            [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim()),
        );
        const display = text.filter((el) =>
          getComputedStyle(el).fontFamily.includes("Plus Jakarta Sans"),
        );
        const heading = document.querySelector(".ageCard h1");
        return {
          jakartaTextElements: display.length,
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
          ageHeadingFits: !heading || heading.scrollWidth <= heading.clientWidth + 1,
        };
      });
      assert.ok(audit.jakartaTextElements > 0, route);
      assert.equal(audit.ageHeadingFits, true, route);
      assert.equal(audit.overflow, false, route + " horizontal overflow");
      if (route === "/") {
        await page.screenshot({ path: `${output}/age-${width}-${zoom}x.png` });
        await page.getByRole("button", { name: "I am 18 or older" }).click();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await page.screenshot({ path: `${output}/home-${width}-${zoom}x.png` });
      }
      results.push({ route, width, zoom, ...audit });
    }
    await page.close();
  }
} finally {
  await browser.close();
  await writeFile(
    `${output}/checks.json`,
    JSON.stringify(
      {
        observedAt: new Date().toISOString(),
        provenance:
          "Local Chromium, GET-only, rendered CSS and geometry; 2x browser zoom emulated with half-size CSS viewport and deviceScaleFactor 2",
        results,
      },
      null,
      2,
    ) + "\n",
  );
}
console.log(`Passed ${results.length} route/viewport typography checks`);
