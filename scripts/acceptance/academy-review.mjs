const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const origin = process.env.TEST_ORIGIN || "http://127.0.0.1:4173";
const out = process.env.OUTPUT || "/tmp/tngo-academy-review";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
});
const routes = [
  "",
  "firearms-101",
  "skills-and-training",
  "gunsmith",
  "sport-shooting",
  "advanced-skills",
];
const results = [];
for (const [device, width, height] of [
  ["phone", 390, 844],
  ["desktop", 1440, 1000],
]) {
  const context = await browser.newContext({
    viewport: { width, height },
    isMobile: device === "phone",
    hasTouch: device === "phone",
    deviceScaleFactor: 1,
  });
  await context.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
  const page = await context.newPage();
  for (const slug of routes) {
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const response = await page.goto(origin + "/academy" + (slug ? "/" + slug : ""), {
      waitUntil: "networkidle",
      timeout: 60000,
    });
    assert.equal(response.status(), 200);
    await page.locator(".taReviewPage").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => ({
      title: document.querySelector(".taReviewPage h1").textContent,
      overflow: document.documentElement.scrollWidth > innerWidth,
      hero: document.querySelector(".taReviewHero").getBoundingClientRect().toJSON(),
      tiles: [...document.querySelectorAll(".taReviewPage .taMedia")].map((x) =>
        x.getBoundingClientRect().toJSON(),
      ),
      courses: document.querySelectorAll('[aria-label="Course cover placeholder"]').length,
      body: document.querySelector("main").innerText,
    }));
    assert.equal(metrics.overflow, false);
    assert.equal(metrics.courses, 1);
    assert.doesNotMatch(
      metrics.body,
      /TNGO Test|Range Day|Competition Shooting|Specialist Courses/,
    );
    for (const tile of metrics.tiles) {
      assert.equal(Math.round(tile.width), device === "phone" ? 358 : 410);
      assert.ok(Math.abs(tile.height - (device === "phone" ? 201.375 : 231)) < 1);
    }
    if (device === "phone") {
      const row = page.locator(".taRow[tabindex]").first();
      const snap = await row.evaluate(async (e) => {
        e.scrollTo({ left: 382, behavior: "instant" });
        await new Promise((r) => setTimeout(r, 200));
        return {
          left: e.scrollLeft,
          width: e.clientWidth,
          snap: getComputedStyle(e).scrollSnapType,
        };
      });
      assert.ok(Math.abs(snap.left - 382) < 1);
      assert.equal(snap.snap, "x mandatory");
      await row.evaluate((e) => e.scrollTo({ left: 0, behavior: "instant" }));
    }
    assert.equal(errors.length, 0, errors.join("\n"));
    await page.screenshot({
      path: out + "/" + (slug || "home") + "-" + device + ".png",
      fullPage: true,
    });
    results.push({ route: slug || "home", device, ...metrics, errors });
  }
  await context.close();
}
await browser.close();
await writeFile(out + "/checks.json", JSON.stringify(results, null, 2));
console.log(
  JSON.stringify(
    results.map(({ route, device, title, courses, overflow, errors }) => ({
      route,
      device,
      title,
      courses,
      overflow,
      errors,
    })),
    null,
    2,
  ),
);
