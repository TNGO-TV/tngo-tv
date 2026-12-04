import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const { chromium } = await import(pathToFileURL(resolve(process.env.TNGO_PLAYWRIGHT_MODULE)).href);
const origin = process.env.TNGO_ACCEPTANCE_ORIGIN || "http://127.0.0.1:5173";
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
const results = [];
try {
  for (const width of [360, 844, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.addInitScript(() => sessionStorage.setItem("tngo-age-confirmed", "yes"));
    const go = async (path) => {
      await page.goto(origin + path);
      await page.waitForFunction(() => window.Clerk?.loaded);
      await page.waitForTimeout(600);
    };
    await go("/academy/firearms-101");
    if (width < 901) {
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.getByRole("link", { name: "Watch", exact: true }).focus();
      await page.keyboard.press("Escape");
      assert.equal(
        await page
          .getByRole("button", { name: "Menu", exact: true })
          .evaluate((el) => el === document.activeElement),
        true,
      );
      await page.getByRole("button", { name: "Menu", exact: true }).click();
      await page.locator(".academyNav summary").click();
      await page.getByRole("link", { name: "Academy home", exact: true }).click();
      await page.waitForURL("**/academy");
      await go("/academy/firearms-101");
    }
    const search = page.getByLabel("Search Firearms 101 courses and topics");
    await search.fill("no-matching-topic");
    await page.getByRole("button", { name: "Clear search", exact: true }).waitFor();
    assert.equal(await page.locator("#planned-courses-heading").locator("..").count(), 1);
    assert.equal(await page.locator(".academyCourseCard").count(), 0);
    await page.getByRole("button", { name: "Clear search", exact: true }).click();
    await search.fill("Critical Gun Care");
    await page.waitForFunction(() => document.querySelectorAll(".academyCourseCard").length === 2);
    await page.getByRole("link", { name: /View topic/ }).click();
    await page.waitForURL("**/academy/upcoming/firearms-101#topic-3");
    await page.waitForTimeout(600);
    assert.ok(
      await page
        .locator("#topic-3")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().top >=
            document.querySelector(".siteHeader").getBoundingClientRect().bottom,
        ),
    );
    assert.equal(await page.locator("video").count(), 0);
    await page.getByRole("link", { name: "Essentials", exact: true }).click();
    await page.waitForTimeout(500);
    assert.ok(
      await page
        .locator("#essentials")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().top >=
            document.querySelector(".siteHeader").getBoundingClientRect().bottom,
        ),
    );
    for (const slug of [
      "reloading-beginner",
      "get-prs-ready",
      "be-prepared-protecting-your-castle",
      "firearms-101",
    ]) {
      await go("/academy/upcoming/" + slug);
      assert.equal(await page.locator("video").count(), 0);
      assert.match(await page.locator("main").innerText(), /not available to watch yet/);
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
      );
    }
    await go("/watch?channel=missing");
    await page.getByRole("link", { name: "Choose another film" }).click();
    await page.waitForURL("**/watch");
    await page.waitForTimeout(600);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
      false,
    );
    await page.screenshot({ path: `/tmp/tngo-resume-watch-${width}.png` });
    results.push({
      width,
      menuFocusRecovery: width < 901,
      searchAndClear: true,
      topicAndSectionLinks: true,
      fourHonestCoursePlans: true,
      unavailableChannelRecovery: true,
      noOverflow: true,
    });
    await page.close();
  }
  console.log(JSON.stringify({ origin, results }));
} finally {
  await browser.close();
}
