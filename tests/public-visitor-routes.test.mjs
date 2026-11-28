import { launchBrowser } from "./support/browser.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import { startVisitorWorker } from "./support/public-visitor-worker.mjs";
import { load } from "./helpers/studios-fixture.mjs";

test("the visitor restriction follows the server access level and the enforcement switch", async () => {
  for (const enforced of [false, true])
    for (const level of ["visitor", "member_unverified", "member"]) {
      let reads = 0;
      const { visitorPlaybackResponse } = await load("lib/server/public-visitor.ts", {
        PAYWALL_ENFORCED: enforced,
        getAccess: async () => {
          reads++;
          return { level };
        },
      });
      const response = await visitorPlaybackResponse();
      assert.equal(reads, Number(enforced));
      assert.equal(response?.status ?? null, enforced && level === "visitor" ? 403 : null);
    }
});

test(
  "visitor HTML on every public page has no outbound anchors and member actions open Join",
  { timeout: 300000 },
  async (t) => {
    const origin = await startVisitorWorker(t);
    const browser = await launchBrowser(chromium);
    t.after(() => browser.close());
    const page = await browser.newPage();
    const brands = ["pof-usa", "hardy-rifles", "archon-firearms", "grayboe-rifle-stocks"];
    const paths = [
      "/",
      "/news",
      "/news/latest",
      "/news/figma-check-article",
      "/brands",
      ...brands.flatMap((s) => ["/brands/" + s, "/brands/" + s + "/library"]),
      "/academy",
      "/creators",
      "/calendar",
      "/calendar/figma-check-event",
      "/advertise",
      "/enquire",
      "/install",
      "/legal",
      ...["privacy", "terms", "community", "copyright", "creators"].map((p) => "/legal/" + p),
      "/sign-in",
      "/sign-up",
    ];
    for (const path of paths) {
      const response = await page.request.get(origin + path);
      assert.equal(response.status(), 200, path);
      const html = await response.text();
      const result = await page.evaluate((html) => {
        const doc = new DOMParser().parseFromString(html, "text/html");
        return {
          hasPrompt: !!doc.querySelector("#visitor-join"),
          outside: [...doc.querySelectorAll("a[href]")].filter(
            (a) => new URL(a.getAttribute("href"), "https://tngo.tv").origin !== "https://tngo.tv",
          ).length,
        };
      }, html);
      assert.deepEqual(result, { hasPrompt: true, outside: 0 }, path);
    }
    for (const path of [
      "/watch",
      "/tv",
      "/search",
      "/shooting-sports",
      "/brand-channel-guide",
      "/creators/sign-up",
    ]) {
      const response = await page.request.get(origin + path, { maxRedirects: 0 });
      assert.equal(response.status(), 307, path);
      assert.equal(new URL(response.headers().location, origin).hash, "#visitor-join", path);
    }
    for (const path of [
      "/api/v1/official-channel-media/id/playback",
      "/api/v1/creator-films/id/playback",
      "/api/v1/business-films/id/playback",
      "/api/v1/playback/content/id",
    ]) {
      const response = await page.request.get(origin + path);
      assert.equal(response.status(), 403, path);
      assert.deepEqual(await response.json(), { error: "MEMBERSHIP_REQUIRED" });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/brands/hardy-rifles", { waitUntil: "networkidle" });
    await page.locator("dialog.age[open]").waitFor();
    const fitsViewport = () => document.documentElement.scrollWidth <= window.innerWidth;
    assert.equal(
      await page.evaluate(fitsViewport),
      true,
      "brand entry fits a narrow desktop window",
    );
    await page.getByRole("button", { name: /^I am 18 or older/i }).click();
    await page.locator('[data-figma-device="phone"]').waitFor();
    assert.equal(await page.evaluate(fitsViewport), true, "the hydrated phone frame still fits");
    await page.goto(origin + "/brands/pof-usa", { waitUntil: "networkidle" });
    const age = page.getByRole("button", { name: /^I am 18 or older/i });
    if (await age.isVisible()) await age.click();
    await page.waitForFunction(() => !document.querySelector("dialog.age"));
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const follow = page.getByRole("button", { name: /Join TNGO to follow/i });
    await follow.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Members only." });
    await dialog.waitFor();
    assert.equal(
      await dialog.getByRole("link", { name: "Join TNGO" }).getAttribute("href"),
      "/sign-up",
    );
    await page.keyboard.press("Escape");
    assert.equal(await dialog.isVisible(), false);
    const playbackRequests = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith("/slots/hero/playback"))
        playbackRequests.push(request.method());
    });
    await page.goto(origin + "/visitor-playback-fixture", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await dialog.waitFor();
    assert.deepEqual(playbackRequests, []);
  },
);

test(
  "paywall-off Home, News and brand pages keep the base anchors",
  { timeout: 300000 },
  async (t) => {
    const origin = await startVisitorWorker(t, false);
    const browser = await launchBrowser(chromium);
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.setViewportSize({ width: 412, height: 823 });
    await page.goto(origin + "/legal/privacy", { waitUntil: "networkidle" });
    await page.locator('[data-figma-device="phone"] .figmaProse').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const measured = await page.evaluate(async () => {
      const prose = document.querySelector(".figmaProse");
      const content = prose.closest("[data-grow-content]");
      const frameBox = content.parentElement;
      const heights = [];
      for (let index = 0; index < 8; index++) {
        await new Promise(requestAnimationFrame);
        heights.push(frameBox.offsetHeight);
      }
      return {
        heights,
        fits: frameBox.offsetHeight >= content.offsetTop + prose.offsetHeight - 1,
      };
    });
    assert.ok(measured.fits, "the policy frame fits its complete document");
    assert.equal(new Set(measured.heights.slice(-4)).size, 1, "the policy frame stops growing");
    await page.goto(origin + "/brand-channel-guide", { waitUntil: "networkidle" });
    await page.locator(".setupReviewCard li").first().waitFor({ state: "attached" });
    await page.evaluate(() => document.fonts.ready);
    const guideFonts = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map((entry) => new URL(entry.name).pathname)
        .filter((path) => path.endsWith(".woff2")),
    );
    assert.deepEqual([...new Set(guideFonts)], ["/fonts/PlusJakartaSans-Latin.woff2"]);
    // Server-rendered navigation attributes recorded on the integration base with these fixtures.
    const anchors = [
      ["/", 'a[data-home-layer="Tab"][href="/news"]', { href: "/news", "data-home-layer": "Tab" }],
      [
        "/",
        'a[data-home-layer="More"][href="/news#feature"]',
        { href: "/news#feature", "data-home-layer": "More" },
      ],
      [
        "/news",
        'a.edSearch[href="/search"]',
        { href: "/search", class: "edSearch", "aria-label": "Search" },
      ],
      [
        "/news",
        'a[href="/news/figma-check-article"]',
        { href: "/news/figma-check-article", "aria-label": "Range day notes" },
      ],
      [
        "/brands/pof-usa",
        'a[title="Contact"]',
        {
          href: "https://www.pof-usa.com/contact/",
          title: "Contact",
          "aria-label": "POF USA: Contact",
          target: "_blank",
          rel: "noopener noreferrer",
        },
      ],
    ];
    for (const path of new Set(anchors.map(([path]) => path))) {
      const response = await page.request.get(origin + path);
      assert.equal(response.status(), 200);
      const html = await response.text();
      for (const [, selector, expected] of anchors.filter(([route]) => route === path)) {
        const attrs = await page.evaluate(
          ({ html, selector }) => {
            const doc = new DOMParser().parseFromString(html, "text/html");
            const el = doc.querySelector(selector);
            return (
              el &&
              Object.fromEntries(
                [...el.attributes]
                  .filter((a) => !["style", "data-figma-node"].includes(a.name))
                  .map((a) => [a.name, a.value]),
              )
            );
          },
          { html, selector },
        );
        assert.deepEqual(attrs, expected, path + " " + selector);
      }
      assert.doesNotMatch(html, /<dialog[^>]*id="visitor-join"/);
    }
  },
);
