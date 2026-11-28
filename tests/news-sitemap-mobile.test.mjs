import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright";
import { load } from "./helpers/studios-fixture.mjs";

test("the News sitemap preserves its XML records and fits phone, desktop and TV widths", async (t) => {
  const rows = [];
  const { GET } = await load("app/news/sitemap.xml/route.ts", {
    readPublishedNews: async () => ({ results: rows }),
    canonicalArticleUrl: (slug) => "https://tngo.tv/news/" + slug,
  });
  const css = await readFile(new URL("../public/news/sitemap.css", import.meta.url), "utf8");
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM_PATH ||
      (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const origin = "https://tngo.tv";
  await page.route(origin + "/news/sitemap.xml", async (route) => {
    const response = await GET();
    await route.fulfill({
      contentType: response.headers.get("content-type"),
      body: await response.text(),
    });
  });
  await page.route(origin + "/news/sitemap.css", (route) =>
    route.fulfill({ contentType: "text/css", body: css }),
  );
  for (const count of [0, 1]) {
    if (count)
      rows.push({ slug: "a".repeat(150), headline: "A & B", publishedAt: "2026-11-27T00:00:00Z" });
    for (const width of [390, 1440, 1920]) {
      await page.setViewportSize({ width, height: 844 });
      const response = await page.goto(origin + "/news/sitemap.xml");
      assert.equal(response.status(), 200);
      const actual = await page.evaluate(() => ({
        root: document.documentElement.namespaceURI,
        titles: [
          ...document.getElementsByTagNameNS(
            "http://www.google.com/schemas/sitemap-news/0.9",
            "title",
          ),
        ].map((el) => el.textContent),
        overflow: document.documentElement.scrollWidth > innerWidth,
      }));
      assert.deepEqual(actual, {
        root: "http://www.sitemaps.org/schemas/sitemap/0.9",
        titles: count ? ["A & B"] : [],
        overflow: false,
      });
    }
  }
});
