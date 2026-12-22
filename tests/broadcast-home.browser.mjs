// Production Worker acceptance: run after build with `node tests/broadcast-home.browser.mjs`.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { AGE_COOKIE } from "../scripts/acceptance/rendered-pages-rules.mjs";

const out = "artifacts/broadcast-home";
await mkdir(out, { recursive: true });
const worker = await startCheckerWorker(process.cwd(), [{ route: "/" }]);
const browser = await launchBrowser(chromium, worker.browserOptions);
const results = [];
function visibleSvgRatios() {
  return [...document.querySelectorAll("svg")]
    .filter((svg) => {
      const rect = svg.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && getComputedStyle(svg).visibility !== "hidden";
    })
    .map((svg) => {
      const rect = svg.getBoundingClientRect();
      const box = svg.viewBox.baseVal;
      return {
        html: svg.outerHTML.slice(0, 180),
        renderedRatio: rect.width / rect.height,
        viewBoxRatio: box.width / box.height,
      };
    });
}
async function checkPage(page, route, width, errors) {
  assert.equal(
    await page.locator("body").evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    `${route} overflows at ${width}`,
  );
  for (const svg of await page.evaluate(visibleSvgRatios))
    assert.ok(
      Math.abs(svg.renderedRatio - svg.viewBoxRatio) < 0.05,
      `${route}: distorted icon ${JSON.stringify(svg)}`,
    );
  assert.deepEqual(errors, [], `${route}: browser errors`);
  results.push({ route, width, status: 200, svgRatios: "pass", overflow: "none" });
}
try {
  for (const width of [1440, 390, 1920]) {
    const context = await browser.newContext({
      ignoreHTTPSErrors: true,
      viewport: { width, height: width === 390 ? 844 : width === 1440 ? 900 : 1080 },
      hasTouch: width === 390,
    });
    await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
    const page = await context.newPage();
    const errors = [];
    const requests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) requests.push(request.url());
    });
    assert.equal((await page.goto(worker.origin, { waitUntil: "networkidle" })).status(), 200);
    await page.evaluate(() => document.fonts.ready);
    assert.deepEqual(requests, [], "No external font requests");
    assert.match(
      await page.locator("h1").evaluate((el) => getComputedStyle(el).fontFamily),
      /Barlow/,
    );
    assert.match(
      await page.locator("body").evaluate((el) => getComputedStyle(el).fontFamily),
      /Barlow/,
    );
    const capture = async (name, selector) => {
      const locator = page.locator(selector).first();
      await locator.scrollIntoViewIfNeeded();
      if (selector === "#flares-app")
        await locator.evaluate((element) => {
          const headerHeight = document
            .querySelector("header.tngoHeader")
            .getBoundingClientRect().height;
          window.scrollTo({
            top: element.getBoundingClientRect().top + window.scrollY - headerHeight - 8,
            behavior: "instant",
          });
        });
      await page.screenshot({ path: `${out}/${name}-${width}.png` });
    };
    await capture("hero", ".homeHeroBand");
    const phone = page.getByRole("region", { name: "Interactive TNGO Social phone preview" });
    await phone.scrollIntoViewIfNeeded();
    const postsTab = phone.getByRole("tab", { name: "Flares" });
    const storiesTab = phone.getByRole("tab", { name: "Stories" });
    assert.equal(await postsTab.getAttribute("aria-selected"), "true");
    const flareImg = phone.locator('img[src*="/homepage/pof-flare.webp"]');
    await flareImg.scrollIntoViewIfNeeded();
    await flareImg.evaluate((img) => img.decode());
    assert.ok(
      await flareImg.evaluate((img) => img.complete && img.naturalWidth > 0),
      "POF USA Flare artwork loaded inside phone",
    );
    assert.equal(await flareImg.evaluate((el) => getComputedStyle(el).objectFit), "contain");
    assert.ok(
      await phone.evaluate(
        (el) => el.offsetHeight < innerHeight - document.querySelector(".tngoHeader").offsetHeight,
      ),
    );
    const flareHitBtn = phone.getByRole("button", { name: "Hit" });
    await flareHitBtn.click();
    assert.equal(await flareHitBtn.getAttribute("aria-pressed"), "true");
    await capture("flares-posts", width === 390 ? ".homeFlaresDevice" : "#flares-app");

    await storiesTab.click();
    assert.equal(await storiesTab.getAttribute("aria-selected"), "true");
    assert.ok((await phone.locator("video").count()) > 0, "Archon 9:16 Story video rendered");
    await page.waitForTimeout(450);
    assert.equal(
      await flareHitBtn.getAttribute("aria-pressed"),
      "false",
      "Story reactions are independent",
    );
    const storyFlipBtn = phone.getByRole("button", { name: "Flip" });
    await storyFlipBtn.click();
    assert.equal(
      await phone.getByRole("button", { name: "Flip" }).getAttribute("aria-pressed"),
      "true",
    );
    await capture("flares-stories", width === 390 ? ".homeFlaresDevice" : "#flares-app");

    const chatTab = phone.getByRole("tab", { name: "Chat" });
    await storiesTab.press("ArrowRight");
    assert.equal(await chatTab.getAttribute("aria-selected"), "true");
    await phone.getByRole("button", { name: /Reply/ }).click();
    assert.ok(await phone.getByText("See you there!", { exact: true }).isVisible());
    await capture("chat", ".homeFlaresDevice");
    await chatTab.press("ArrowLeft");
    await storiesTab.press("ArrowLeft");
    assert.equal(await postsTab.getAttribute("aria-selected"), "true");
    assert.equal(await flareHitBtn.getAttribute("aria-pressed"), "true");
    const panel = phone.getByRole("tabpanel");
    await panel.scrollIntoViewIfNeeded();
    const rect = await panel.boundingBox();
    if (width === 390) {
      const cdp = await context.newCDPSession(page);
      const x = rect.x + rect.width - 30,
        y = Math.min(rect.y + rect.height / 2, 760);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x, y, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - 100, y, id: 1 }],
      });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await cdp.detach();
    } else {
      await page.mouse.move(rect.x + rect.width - 30, rect.y + rect.height / 2);
      await page.mouse.down();
      await page.mouse.move(rect.x + 30, rect.y + rect.height / 2, { steps: 8 });
      await page.mouse.up();
    }
    assert.equal(
      await storiesTab.getAttribute("aria-selected"),
      "true",
      "Native swipe switches from Flares to Stories",
    );
    for (const [selectors, panel] of [
      [".homePrivacyTabs button", ".homePrivacyPanels"],
      [".calShow-orgTabs button", ".calShow-groupStack"],
    ]) {
      const heights = new Set();
      const controls = page.locator(selectors);
      for (const tab of await controls.all()) {
        await tab.click();
        heights.add(await page.locator(panel).evaluate((el) => el.offsetHeight));
      }
      assert.equal(heights.size, 1, panel + " should keep its height across all tabs");
      await controls.first().click();
    }
    const rail = page.locator(".calShow-highlightRail");
    assert.equal(await rail.locator("button").count(), 7);
    if (width >= 1440)
      assert.equal(
        await rail.evaluate(
          (el) =>
            [...el.children].filter(
              (card) => card.getBoundingClientRect().right <= el.getBoundingClientRect().right + 1,
            ).length,
        ),
        4,
      );
    await page.getByRole("button", { name: "Next event", exact: true }).click();
    await page.waitForFunction(() => {
      const el = document.querySelector(".calShow-highlightRail");
      return (
        el.firstElementChild.inert &&
        Math.abs(el.children[1].getBoundingClientRect().left - el.getBoundingClientRect().left) < 1
      );
    });
    const artworkAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.deepEqual(artworkAxe.violations, [], "Homepage accessibility, including #flares-app");
    assert.equal(await page.getByText("EVENT CALENDAR", { exact: true }).count(), 0);
    assert.equal(await page.getByText("FEATURED EVENTS · BETA LAUNCH", { exact: true }).count(), 0);
    await page.locator(".calShow-marqueeWrap").scrollIntoViewIfNeeded();
    for (const logo of await page.locator(".calShow-marqueeLogo").all()) {
      await logo.evaluate((image) => image.decode());
    }
    for (const logo of await page.locator(".calShow-logoImg:visible, .calShow-sponsorLogo").all()) {
      await logo.scrollIntoViewIfNeeded();
      await logo.evaluate((image) => image.decode());
    }
    const logoProof = await page.locator(".calShow-marqueeWrap").evaluate((wrap) => {
      const track = wrap.querySelector(".calShow-marqueeTrack");
      const primaryMarks = [
        ...wrap.querySelectorAll(".calShow-marqueeItem:not(.calShow-marqueeItemDup) img"),
      ];
      const dupItems = [...wrap.querySelectorAll(".calShow-marqueeItemDup")];
      const boxes = [
        ...document.querySelectorAll(
          ".calShow-marqueeItem, .calShow-orgLogoFrame, .calShow-orgRail, .calShow-sponsor",
        ),
      ];
      const marqueeLogos = [...wrap.querySelectorAll(".calShow-marqueeLogo")];
      return {
        primaryCount: primaryMarks.length,
        uniquePrimary: new Set(primaryMarks.map((img) => img.src)).size === primaryMarks.length,
        hasSeamlessDuplicateTrack:
          dupItems.length === primaryMarks.length &&
          dupItems.every((el) => el.getAttribute("aria-hidden") === "true"),
        scrolling: track ? getComputedStyle(track).animationName === "calShowMarquee" : false,
        unboxed: boxes.every((el) => {
          const c = getComputedStyle(el);
          return (
            (el.matches(".calShow-orgLogoFrame,.calShow-sponsor")
              ? c.backgroundColor === "rgb(17, 19, 21)"
              : c.backgroundColor === "rgba(0, 0, 0, 0)") &&
            [c.borderTopWidth, c.borderBottomWidth, c.borderLeftWidth, c.borderRightWidth].every(
              (v) => parseFloat(v) === 0,
            )
          );
        }),
        normalized: marqueeLogos.every((img) => {
          const r = img.getBoundingClientRect();
          return (
            img.complete &&
            img.naturalWidth > 0 &&
            r.height >= 40 &&
            r.height <= 55 &&
            getComputedStyle(img).objectFit === "contain"
          );
        }),
      };
    });
    assert.deepEqual(logoProof, {
      primaryCount: 10,
      uniquePrimary: true,
      hasSeamlessDuplicateTrack: true,
      scrolling: true,
      unboxed: true,
      normalized: true,
    });
    for (const [name, selector] of [
      ["logos", ".calShow-marqueeWrap"],
      ["calendar", ".calShow-header"],
      ["academy", "#academy"],
      ["footer", ".legalFooter"],
    ])
      await capture(name, selector);
    assert.equal(await page.getByText("Install TNGO TV / app help").isVisible(), false);
    await checkPage(page, "/", width, errors);
    // The same contact link people use, through client-side navigation from the footer.
    await page.locator("footer").getByRole("link", { name: "Contact", exact: true }).click();
    await page.waitForURL(worker.origin + "/contact");
    await page.getByRole("heading", { name: "Contact TNGO TV" }).waitFor();
    assert.equal(await page.evaluate(async () => (await fetch("/contact")).status), 200);
    for (const name of ["Support", "Advertise", "Pro Squad", "Brands and instructors"])
      assert.equal(await page.getByRole("heading", { name, exact: true }).count(), 1);
    await page.screenshot({ path: `${out}/contact-${width}.png`, fullPage: true });
    await checkPage(page, "/contact", width, errors);
    const contactAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    assert.deepEqual(contactAxe.violations, [], "Contact accessibility");
    await page.goto(worker.origin + "/", { waitUntil: "networkidle" });
    const header = page.locator("header.tngoHeader");
    if (width === 390) await header.getByRole("button", { name: "Menu", exact: true }).click();
    await header.getByRole("button", { name: "Contact", exact: true }).click();
    await header
      .locator(width === 390 ? ".tngoHeaderMenu" : ".tngoHeaderNav")
      .getByRole("link", { name: "Contact", exact: true })
      .filter({ visible: true })
      .click();
    await page.waitForURL(worker.origin + "/contact");
    await page.getByRole("heading", { name: "Contact TNGO TV" }).waitFor();
    for (const route of ["/shooting-sports", "/watch", "/academy", "/news"]) {
      assert.equal(
        (await page.goto(worker.origin + route, { waitUntil: "networkidle" })).status(),
        200,
        route,
      );
      await checkPage(page, route, width, errors);
      if (route === "/academy")
        assert.equal(await page.getByText("TNGO ACADEMY", { exact: true }).count(), 0);
    }
    await context.close();
  }
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(results, null, 2) + "\n");
  await browser.close();
  await worker.close();
}
console.log(JSON.stringify(results, null, 2));
