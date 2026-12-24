import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { publicWorker } from "./helpers/public-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";

test("an empty homepage preserves keyboard focus when the viewport resizes and loads no film player", async (t) => {
  const worker = await publicWorker(t);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    userAgent: "Mozilla/5.0 (Linux; Android 13; Mobile) Mobile Safari/537.36",
  });
  const scripts = [];
  page.on("request", (request) => {
    if (request.resourceType() === "script") scripts.push(new URL(request.url()).pathname);
  });
  await page.goto(new URL("/", await worker.ready).href);
  await page.getByRole("button", { name: /18 or older/ }).click();
  const search = page.locator(".tngoHeader .tngoHeaderIcon");
  await search.focus();
  await page.setViewportSize({ width: 412, height: 844 });
  await page.waitForLoadState("networkidle");
  assert.ok(await search.evaluate((element) => element === document.activeElement));
  // The homepage's 1 KB film-player wrapper may load with the page; the player itself
  // (the Watch film player, its viewer and TngoPlayer) must not load without a film.
  assert.deepEqual(
    scripts.filter((path) => /\/(?:film-viewer|tngo-player)-[^/]+\.js$/.test(path)),
    [],
  );
  assert.ok(scripts.filter((path) => /\/film-player-[^/]+\.js$/.test(path)).length <= 1);
});

test("home shows the full photo edge to edge, moves cards without scrollbars and limits each organisation to four fixtures", async (t) => {
  const worker = await publicWorker(t);
  const browser = await launchBrowser(chromium);
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = await worker.ready;
  await page.context().addCookies([{ name: "tngo_age", value: "1", url: String(url) }]);
  await page.goto(new URL("/", url).href, { waitUntil: "networkidle" });
  assert.equal(await page.locator(".homeNewsBand .homeBandEyebrow").count(), 0);
  assert.match(await page.locator(".legalFooter").innerText(), /TNGO TV, LLC/);
  for (const [width, height] of [
    [390, 844],
    [1456, 700],
    [1920, 1080],
    [1821, 875],
    [2560, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(
      (size) => document.querySelectorAll(".calShow-highlight:not([inert])").length === size,
      width === 390 ? 1 : 4,
    );
    const facts = await page.evaluate(() => {
      const hero = document.querySelector(".homeHeroBackdropImg");
      const frame = hero.getBoundingClientRect();
      const actions = document.querySelector(".homeHeroActions").getBoundingClientRect();
      const wide = document.documentElement.clientWidth;
      const strip = document.querySelector(".calShow-marqueeWrap").getBoundingClientRect();
      const panels = [...document.querySelectorAll(".calShow-groupStack .calShow-fixtureList")];
      return {
        full:
          getComputedStyle(hero).objectFit === "contain" &&
          hero.naturalWidth > 0 &&
          Math.abs(frame.width / frame.height - hero.naturalWidth / hero.naturalHeight) < 0.01 &&
          Math.abs(frame.left) < 1 &&
          Math.abs(frame.right - wide) < 1 &&
          frame.top >= document.querySelector(".tngoHeader").getBoundingClientRect().bottom - 1 &&
          actions.bottom <= innerHeight,
        carousels: [".homeStreamGrid", ".calShow-highlightRail"].map(
          (sel) => getComputedStyle(document.querySelector(sel)).overflowX,
        ),
        strip:
          Math.abs(strip.left) < 1 &&
          Math.abs(strip.right - document.documentElement.clientWidth) < 1,
        heights: [...document.querySelectorAll(".calShow-marqueeLogo")].map(
          (el) => el.getBoundingClientRect().height,
        ),
        counts: panels.map((el) => el.querySelectorAll(".calShow-fixtureRow").length),
        footer: getComputedStyle(document.querySelector(".legalFooterDetails p")).color,
      };
    });
    assert.equal(facts.full, true, String(width));
    assert.deepEqual(facts.carousels, ["clip", "clip"]);
    assert.equal(facts.strip, true);
    assert.ok(
      facts.heights.length &&
        Math.min(...facts.heights) === 40 &&
        Math.max(...facts.heights) === 55,
    );
    assert.equal(Math.max(...facts.counts), 4);
    assert.equal(facts.footer, "rgb(255, 255, 255)");
  }
  const rail = page.locator(".calShow-highlightRail");
  await page.getByRole("button", { name: "Next event", exact: true }).click();
  await page.waitForFunction(() => document.querySelector(".calShow-highlight").inert);
  assert.equal(await rail.evaluate((el) => el.scrollLeft), 0);
  await rail.locator("button").nth(1).press("ArrowLeft");
  await page.waitForFunction(
    () => document.activeElement === document.querySelector(".calShow-highlight"),
  );
});
