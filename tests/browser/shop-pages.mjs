import { launchBrowser } from "../support/browser.mjs";
import { chromium } from "../../.sites-runtime/browser/node_modules/playwright/index.mjs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const origin = process.env.TNGO_BROWSER_ORIGIN ?? "http://127.0.0.1:4311";
const routes = (process.env.TNGO_SHOP_ROUTES ?? "/shop").split(",");
const evidence = "docs/testing/evidence/BUILDER-A-SHOP";
await mkdir(evidence, { recursive: true });
const browser = await launchBrowser(chromium, {
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const results = [];
try {
  for (const width of [390, 1440, 1920]) {
    const context = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : width === 1440 ? 900 : 1080 },
    });
    const page = await context.newPage();
    const accountRequests = [];
    const failures = [],
      apiFailures = [],
      consoleErrors = [];
    page.on("response", (r) => {
      if (r.url().includes("/api/shop/products") && r.status() >= 400)
        apiFailures.push({ url: r.url(), status: r.status() });
    });
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("request", (r) => {
      if (/\/api\/(?:account|shop\/(?:cart|orders|studio))/.test(r.url()))
        accountRequests.push(r.url());
    });
    page.on("pageerror", (e) => failures.push(e.message));
    if (process.env.TNGO_SHOP_REAL_D1 !== "1")
      await page.route("**/api/shop/products**", (r) =>
        r.fulfill({ json: { products: [], next: null } }),
      );
    for (const route of routes) {
      consoleErrors.length = 0;
      apiFailures.length = 0;
      const response = await page.goto(origin + route, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      assert.equal(response.status(), 200, route);
      const root = page.locator("#shop-root");
      await root.waitFor();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        true,
        `overflow ${route} ${width}`,
      );
      assert.equal(await root.locator("h1").count(), 1);
      assert.equal(
        await root.locator("[data-placeholder-kind=portrait]").count(),
        route === "/shop" ? 4 : route === "/shop/product" ? 1 : 0,
      );
      if (!["/shop", "/shop/product"].includes(route))
        assert.equal(await root.locator(".shopRow").count(), 3);
      if (route === "/shop/orders/order") {
        assert.equal(await root.locator(".shopOrderSummary dt").count(), 3);
        assert.equal(await root.locator(".shopOrderSummary dd").count(), 3);
      }
      const media = await root.locator(".shopTile .edMedia.edPlacecard").evaluateAll((nodes) =>
        nodes.map((n) => {
          const s = getComputedStyle(n);
          const r = n.getBoundingClientRect();
          return {
            background: s.backgroundColor,
            border: s.borderWidth,
            shadow: s.boxShadow,
            radius: s.borderRadius,
            width: r.width,
            height: r.height,
          };
        }),
      );
      assert.ok(
        media.every(
          (s) =>
            s.background === "rgb(226, 229, 221)" &&
            s.border === "0px" &&
            s.shadow === "none" &&
            s.radius === "10px" &&
            Math.abs(s.height - s.width * 1.25) < 0.01,
        ),
        JSON.stringify(media),
      );
      if (width >= 1440)
        assert.equal(await root.locator(".foundationsAccount a").first().innerText(), "Sign in");
      const environmentConsoleErrors = consoleErrors.filter(
        (message) =>
          message.includes("Content Security Policy") &&
          /https:\/\/tngo\.tv\/(?:favicon\.svg|icons\/apple-touch-icon\.png)/.test(message),
      );
      const applicationConsoleErrors = consoleErrors.filter(
        (message) => !environmentConsoleErrors.includes(message),
      );
      assert.deepEqual(applicationConsoleErrors, []);
      assert.deepEqual(apiFailures, []);
      await root.screenshot({
        path: `${evidence}/${route.replaceAll("/", "-").replace(/^-/, "")}-${width}.png`,
      });
      await page.keyboard.press("ArrowDown");
      assert.equal(
        await page.evaluate(() => document.activeElement.hasAttribute("data-tv-focus")),
        true,
      );
      results.push({
        route,
        width,
        source: process.env.TNGO_SHOP_REAL_D1 === "1" ? "local D1" : "empty API boundary",
        overflow: false,
        pageErrors: [...failures],
        accountRequests: [...accountRequests],
        media,
        apiFailures: [...apiFailures],
        applicationConsoleErrors,
        environmentConsoleErrors,
      });
      assert.deepEqual(failures, []);
      assert.deepEqual(accountRequests, []);
    }
    await context.close();
  }
} finally {
  await browser.close();
}
let previous = [];
try {
  previous = JSON.parse(await readFile(`${evidence}/browser-results.json`, "utf8"));
} catch {}
const combined = new Map(
  [...previous, ...results].map((row) => [`${row.route}:${row.width}`, row]),
);
await writeFile(
  `${evidence}/browser-results.json`,
  JSON.stringify([...combined.values()], null, 2) + "\n",
);
console.log(JSON.stringify(results));
