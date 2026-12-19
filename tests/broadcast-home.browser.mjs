// Production Worker acceptance: run after build with `node tests/broadcast-home.browser.mjs`.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { startCheckerWorker } from "../scripts/local-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { AGE_COOKIE } from "../scripts/acceptance/rendered-pages-rules.mjs";

const out = "tests/broadcast-evidence/after";
// Diagnostic captures keep known ownership blockers visible; default mode remains strict.
const captureBlockers = process.argv.includes("--capture-blockers");
await mkdir(out, { recursive: true });
const worker = await startCheckerWorker(process.cwd(), [{ route: "/" }]);
const browser = await launchBrowser(chromium);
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
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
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
      /Barlow Condensed/,
    );
    assert.match(
      await page.locator("body").evaluate((el) => getComputedStyle(el).fontFamily),
      /Barlow/,
    );
    const capture = async (name, selector) => {
      const locator = page.locator(selector).first();
      await locator.scrollIntoViewIfNeeded();
      if (selector === "#every-screen")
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
    const stage = page.getByRole("region", { name: "Brand Flares and Stories" });
    await stage.scrollIntoViewIfNeeded();
    const pofTab = stage.getByRole("tab", { name: "POF USA Flare" });
    const archonTab = stage.getByRole("tab", { name: "Archon Firearms Story" });
    const bergerTab = stage.getByRole("tab", { name: "Berger Bullets Flare" });
    await bergerTab.click();
    assert.equal(await bergerTab.getAttribute("aria-selected"), "true");
    assert.equal(await stage.getByRole("link").getAttribute("href"), "/brands/berger-bullets");
    await capture("phone-berger", "#every-screen");
    await pofTab.click();
    assert.equal(await pofTab.getAttribute("aria-selected"), "true");
    assert.equal(await stage.getByRole("link").getAttribute("href"), "/brands/pof-usa");
    await capture("phone-pof", "#every-screen");
    await stage.getByRole("button", { name: "Next featured artwork" }).click();
    assert.equal(await archonTab.getAttribute("aria-selected"), "true");
    assert.equal(await stage.getByRole("link").getAttribute("href"), "/brands/archon-firearms");
    await capture("phone-archon", "#every-screen");
    const sectionBox = await page.locator("#every-screen").boundingBox();
    const headerBox = await page.locator("header.tngoHeader").boundingBox();
    assert.ok(
      sectionBox.height <= page.viewportSize().height - headerBox.height,
      "Phone stage fits below the sticky header",
    );
    await stage.getByRole("button", { name: "Previous featured artwork" }).click();
    assert.equal(await pofTab.getAttribute("aria-selected"), "true");
    await archonTab.click();
    await archonTab.press("ArrowLeft");
    assert.equal(await pofTab.getAttribute("aria-selected"), "true");
    const panel = stage.getByRole("tabpanel");
    const rect = await panel.boundingBox();
    if (width === 390) {
      const cdp = await context.newCDPSession(page);
      const x = rect.x + rect.width - 30,
        y = rect.y + rect.height / 2;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: x - 100, y }],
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
      await archonTab.getAttribute("aria-selected"),
      "true",
      "Native swipe changes artwork",
    );
    assert.ok(
      await stage.getByRole("img").evaluate((img) => img.complete && img.naturalWidth > 0),
      "Real artwork loaded",
    );
    assert.equal(
      await stage.locator('a[href*="shop"], a[href^="http"]').count(),
      0,
      "Stage is channel navigation only",
    );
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
    if (captureBlockers) {
      await page.getByRole("heading", { name: "Members only." }).waitFor();
      await page.screenshot({ path: `${out}/contact-blocked-${width}.png` });
      const response = await page.goto(worker.origin + "/contact", { waitUntil: "networkidle" });
      await page.screenshot({ path: `${out}/contact-direct-${width}.png` });
      results.push({
        route: "/contact",
        width,
        status: response.status(),
        footerNavigation: "blocked",
        verified: false,
      });
    } else {
      await page.waitForURL(worker.origin + "/contact").catch(async (error) => {
        await page.screenshot({ path: `${out}/contact-blocked-${width}.png` });
        throw error;
      });
      await page.getByRole("heading", { name: "Contact TNGO TV" }).waitFor();
      assert.equal((await context.request.get(worker.origin + "/contact")).status(), 200);
      for (const name of ["Support", "Advertise", "Pro Squad", "Inquiries"])
        assert.equal(await page.getByRole("heading", { name, exact: true }).count(), 1);
      await page.screenshot({ path: `${out}/contact-${width}.png` });
      await checkPage(page, "/contact", width, errors);
    }
    for (const route of ["/shooting-sports", "/watch", "/academy", "/news"]) {
      assert.equal(
        (await page.goto(worker.origin + route, { waitUntil: "networkidle" })).status(),
        200,
        route,
      );
      await checkPage(page, route, width, errors);
    }
    await context.close();
  }
} finally {
  await writeFile(`${out}/report.json`, JSON.stringify(results, null, 2) + "\n");
  await browser.close();
  await worker.close();
}
console.log(JSON.stringify(results, null, 2));
