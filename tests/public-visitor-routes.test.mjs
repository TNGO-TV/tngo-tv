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
      const { visitorViewRequired } = await load("lib/server/public-visitor.ts", {
        PAYWALL_ENFORCED: enforced,
        getAccess: async () => {
          reads++;
          return { level };
        },
      });
      const restricted = await visitorViewRequired();
      assert.equal(reads, Number(enforced));
      assert.equal(restricted, enforced && level === "visitor");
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
    for (const slug of [
      "pof-usa",
      "hardy-rifles",
      "archon-firearms",
      "grayboe-rifle-stocks",
      "keltec-usa",
    ]) {
      const response = await page.request.get(origin + "/brands/" + slug);
      assert.equal(response.status(), 404, slug);
    }
    const paths = [
      "/",
      "/news",
      "/news/latest",
      "/news/fixture-article",
      "/brands",
      "/brands/visitor-test",
      "/brands/visitor-test/library",
      "/academy",
      "/creators",
      "/calendar",
      "/calendar/fixture-event",
      "/advertise",
      "/enquire",
      "/install",
      "/legal",
      ...["privacy", "terms", "community", "copyright", "creators"].map((p) => "/legal/" + p),
      "/sign-in",
      "/sign-up",
      // Free tier: the Watch feed and the public channel pages are open to visitors.
      "/watch",
      "/shooting-sports",
      "/search",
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
    for (const path of ["/tv", "/brand-channel-guide", "/creators/sign-up"]) {
      const response = await page.request.get(origin + path, { maxRedirects: 0 });
      assert.equal(response.status(), 307, path);
      const join = new URL(response.headers().location, origin);
      assert.equal(join.pathname, "/sign-up", path);
      assert.equal(join.searchParams.get("return_to"), path);
    }
    // Film playback reaches its handler, which applies the free-tier rules; an unknown film is 404.
    for (const path of [
      "/api/v1/official-channel-media/id/playback",
      "/api/v1/creator-films/id/playback",
      "/api/v1/business-films/id/playback",
    ]) {
      const response = await page.request.get(origin + path);
      assert.equal(response.status(), 404, path);
    }
    const homepage = await page.request.get(origin + "/api/v1/homepage/slots/hero/playback");
    assert.equal(homepage.status(), 401);
    assert.deepEqual(await homepage.json(), { error: "AUTHENTICATION_REQUIRED" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + "/brands/visitor-test", { waitUntil: "networkidle" });
    await page.locator("dialog.age[open]").waitFor();
    const fitsViewport = () => document.documentElement.scrollWidth <= window.innerWidth;
    assert.equal(
      await page.evaluate(fitsViewport),
      true,
      "brand entry fits a narrow desktop window",
    );
    await page.getByRole("button", { name: /^I am 18 or older/i }).click();
    await page.waitForFunction(() => !document.querySelector("dialog.age"));
    await page.getByRole("heading", { level: 1 }).waitFor();
    assert.equal(await page.evaluate(fitsViewport), true, "the hydrated phone page still fits");
    await page.goto(origin + "/brands/visitor-test", { waitUntil: "networkidle" });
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
    // Unlisted paths: the designed not-found page for whole-page requests, JSON for APIs.
    for (const path of ["/unknown-route", "/watch/unknown/deeper"]) {
      const response = await page.request.get(origin + path, { headers: { accept: "text/html" } });
      assert.equal(response.status(), 404, path);
      assert.match(response.headers()["content-type"], /^text\/html/, path);
      assert.match(await response.text(), /Off target\./, path);
    }
    const missingApi = await page.request.get(origin + "/api/unknown-route");
    assert.equal(missingApi.status(), 404);
    assert.deepEqual(await missingApi.json(), { error: "NOT_FOUND" });
    const playbackRequests = [];
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.endsWith("/slots/hero/playback"))
        playbackRequests.push(request.method());
    });
    await page.goto(origin + "/news/visitor-playback-fixture", { waitUntil: "networkidle" });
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
    // Server-rendered navigation attributes recorded on the integration base with these fixtures.
    const anchors = [
      // One site header on every page (app/site-header.tsx).
      [
        "/",
        '.tngoHeaderNav a[href="/news?category=sport"]',
        { href: "/news?category=sport", class: "tngoHeaderDropLink" },
      ],
      [
        "/",
        '.tngoHeader a[href="/search"]',
        { href: "/search", "aria-label": "Search TNGO", class: "tngoHeaderIcon" },
      ],
      [
        "/news",
        '.tngoHeaderNav button[aria-controls="tngo-nav-panel-news"]',
        {
          type: "button",
          class: "tngoHeaderDropTrigger",
          "aria-expanded": "false",
          "aria-controls": "tngo-nav-panel-news",
          "data-active": "true",
        },
      ],
      [
        "/news",
        'a[href="/news/fixture-article"]',
        {
          href: "/news/fixture-article",
          class:
            "group flex flex-col border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime",
        },
      ],
      [
        "/brands/visitor-test",
        'a[title="Contact"]',
        {
          href: "https://fixture.test/contact?utm_source=tngo.tv&utm_medium=referral&utm_campaign=brand_page",
          referrerpolicy: "origin",
          title: "Contact",
          "aria-label": "Fixture visitor-test: Contact",
          target: "_blank",
          rel: "noopener",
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
                [...el.attributes].filter((a) => a.name !== "style").map((a) => [a.name, a.value]),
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
