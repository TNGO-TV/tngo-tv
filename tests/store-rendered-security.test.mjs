import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startCheckerWorker } from "./helpers/trigger-page-worker.mjs";
import { launchBrowser } from "./support/browser.mjs";
import { AGE_COOKIE } from "../scripts/acceptance/rendered-pages-rules.mjs";

// Real built entry points; all data and identity live only in the disposable local Worker.
// No cart, purchase, fulfilment, payment or external provider requests are made.
test(
  "store entry points render safe ordinary goods, complete pages and lazy owner tabs",
  { timeout: 180000 },
  async () => {
    const owner = {
      route: "/shop/cms",
      identity: { id: "fixture_owner", email: "owner@tngo.test" },
      fixture: "tests/fixtures/pages/store-security.sql",
    };
    const worker = await startCheckerWorker(process.cwd(), [owner]);
    let browser;
    try {
      browser = await launchBrowser(chromium, worker.browserOptions);
      const sanitizerPage = await browser.newPage();
      await sanitizerPage.addScriptTag({ path: "node_modules/dompurify/dist/purify.js" });
      const sanitized = await sanitizerPage.evaluate(() => ({
        version: window.DOMPurify.version,
        html: window.DOMPurify.sanitize("<p>Cotton cap &amp; tote</p>"),
      }));
      assert.equal(sanitized.version, "3.5.0");
      assert.equal(sanitized.html, "<p>Cotton cap &amp; tote</p>");
      await sanitizerPage.close();
      for (const width of [390, 1440, 1920]) {
        const context = await browser.newContext({ viewport: { width, height: 1000 } });
        await context.route("**/*", (route) =>
          new URL(route.request().url()).origin === worker.origin
            ? route.continue()
            : route.abort(),
        );
        await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        const response = await page.goto(worker.origin + "/shop", { waitUntil: "networkidle" });
        assert.equal(response.status(), 200);
        assert.doesNotMatch(
          await response.text(),
          /PRIVATE_READ_SENTINEL|987654|PRIVATE_PROVIDER_SENTINEL/,
        );
        assert.equal(await page.locator(".storeCard").count(), 24);
        assert.equal(await page.locator(".sfLux-announce, .storeLoyaltyRibbon").count(), 1);
        assert.doesNotMatch(await page.locator("main").innerText(), /shop\.tngo\.tv\/cms/i);
        const tiles = page.locator(".sfLux-deptTile");
        assert.equal(await tiles.count(), 6);
        for (const tile of await tiles.all()) {
          assert.ok(await tile.isVisible());
          assert.equal(
            await tile.evaluate((el) => getComputedStyle(el).backgroundColor),
            "rgb(255, 255, 255)",
          );
          for (const [selector, ink] of [
            [".sfLux-deptTitle", "rgb(17, 19, 21)"],
            [".sfLux-deptSub", "rgb(74, 79, 85)"],
          ]) {
            const label = tile.locator(selector);
            assert.ok((await label.innerText()).trim());
            assert.equal(await label.evaluate((el) => getComputedStyle(el).color), ink);
          }
        }
        const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
        assert.doesNotMatch(ld, /[<>&\u2028\u2029]/);
        assert.ok(JSON.parse(ld)["@graph"]);
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
          false,
        );
        if (width === 390) {
          const seen = [];
          while (true) {
            seen.push(
              ...(await page
                .locator(".storeCard")
                .evaluateAll((cards) => cards.map((c) => c.getAttribute("href")))),
            );
            const next = page.getByRole("link", { name: "Next page", exact: true });
            if (!(await next.count())) break;
            const target = await next.getAttribute("href");
            const previousFirst = await page.locator(".storeCard").first().getAttribute("href");
            await next.click();
            try {
              await page.waitForURL(worker.origin + target);
            } catch (error) {
              // Product cursor paths only: no cookies, identity or request headers.
              console.error(
                "Store pagination state:",
                JSON.stringify({
                  expected: target,
                  actual: new URL(page.url()).pathname + new URL(page.url()).search,
                  first: await page.locator(".storeCard").first().getAttribute("href"),
                  previousFirst,
                }),
              );
              throw error;
            }
            await page.waitForFunction(
              (previous) => document.querySelector(".storeCard")?.getAttribute("href") !== previous,
              previousFirst,
            );
            await page.waitForLoadState("networkidle");
          }
          assert.equal(seen.length, 61);
          assert.equal(new Set(seen).size, 61);
          assert.ok(seen.slice(0, 21).every((href) => Number(href.slice(-3)) % 3 === 0));
          await page.getByRole("link", { name: "First page", exact: true }).click();
          await page.getByRole("searchbox", { name: "Search TNGO Store" }).fill("Cotton Works");
          await page.getByRole("combobox", { name: "Sort products" }).selectOption("price-desc");
          await page.getByRole("button", { name: "Apply", exact: true }).click();
          await page.waitForLoadState("networkidle");
          assert.match(page.url(), /sort=price-desc/);
          assert.equal(await page.locator(".storeCard").count(), 24);
          await page.getByRole("link", { name: "Next page", exact: true }).click();
          await page.waitForLoadState("networkidle");
          await page.waitForFunction(() => document.querySelectorAll(".storeCard").length === 6);
          assert.equal(await page.locator(".storeCard").count(), 6);
        }
        // Waiting for the network to go quiet timed out twice on CI here, right after the paging above.
        // React may also redraw the department row once after load, so each read takes the row whole.
        await page.goto(worker.origin + "/shop?collection=tngo-collabs", { waitUntil: "load" });
        const selected = await page.evaluate(() =>
          [...document.querySelectorAll('.sfLux-deptTile[data-selected="true"]')].map((tile) => ({
            background: getComputedStyle(tile).backgroundColor,
            labels: [...tile.querySelectorAll(".sfLux-deptTitle, .sfLux-deptSub")].map(
              (label) => getComputedStyle(label).color,
            ),
          })),
        );
        assert.deepEqual(selected, [
          {
            background: "rgb(17, 19, 21)",
            labels: ["rgb(255, 255, 255)", "rgb(255, 255, 255)"],
          },
        ]);
        const detail = await page.goto(worker.origin + "/shop/cotton-cap-000", {
          waitUntil: "load",
        });
        assert.equal(detail.status(), 200);
        assert.doesNotMatch(
          await detail.text(),
          /PRIVATE_READ_SENTINEL|PRIVATE_PROVIDER_SENTINEL|987654/,
        );
        assert.ok(
          await page.getByText("Guest checkout is currently unavailable.", { exact: true }).count(),
        );
        assert.equal(await page.locator('input[type="email"]').count(), 0);
        const productLd = await page
          .locator('script[type="application/ld+json"]')
          .first()
          .textContent();
        assert.doesNotMatch(productLd, /[<>&\u2028\u2029]/);
        assert.equal(JSON.parse(productLd)["@graph"][0].name, "Limited cotton cap & tote");
        assert.equal(
          await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
          false,
        );
        assert.deepEqual(errors, []);
        await context.close();
      }
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      await context.route("**/*", (route) =>
        new URL(route.request().url()).origin === worker.origin ? route.continue() : route.abort(),
      );
      await worker.configure(context, owner);
      const sessions = (await context.cookies()).filter(
        (cookie) => cookie.name === "__Host-tngo-session",
      );
      assert.equal(sessions.length, 1);
      assert.equal(
        sessions[0].httpOnly,
        true,
        "The native Trigger cookie is never script-readable",
      );
      await context.addCookies([{ name: AGE_COOKIE, value: "1", url: worker.origin }]);
      const page = await context.newPage();
      const requests = [];
      page.on("request", (request) => {
        if (new URL(request.url()).pathname === "/api/shop/studio") requests.push(request.url());
      });
      await page.goto(worker.origin + "/shop/cms", { waitUntil: "networkidle" });
      const productsResponse = page.waitForResponse((response) =>
        response.url().includes("/api/shop/studio?tab=products"),
      );
      await page.getByRole("tab", { name: /Products/ }).click();
      assert.equal((await productsResponse).status(), 200);
      await page.waitForFunction(() => document.querySelector(".ps-shell"));
      assert.ok(requests.length > 0);
      assert.ok(requests.every((url) => new URL(url).searchParams.get("tab") === "products"));
      const ordersResponse = page.waitForResponse((response) =>
        response.url().includes("/api/shop/studio?tab=orders"),
      );
      await page.getByRole("tab", { name: /Orders/ }).click();
      const orders = await ordersResponse;
      assert.equal(orders.status(), 200);
      assert.doesNotMatch(
        await orders.text(),
        /PRIVATE_READ_SENTINEL|PRIVATE_PROVIDER_SENTINEL|shipping|stripe_/,
      );
      for (const path of [
        "/api/shop/products/cotton-cap-000",
        "/shop/feed.xml",
        "/shop/sitemap.xml",
      ]) {
        const response = await worker.request(context).get(worker.origin + path);
        assert.equal(response.status(), 200);
        assert.doesNotMatch(
          await response.text(),
          /PRIVATE_READ_SENTINEL|PRIVATE_PROVIDER_SENTINEL|987654/,
        );
      }
      await context.close();
    } finally {
      await browser?.close();
      await worker.close();
    }
  },
);
