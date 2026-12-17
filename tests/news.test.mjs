// TNGO News: image header validation, public feed serialization, host-based indexing,
// partner CORS, RSS escaping, series ordering/slugs, and worker cron/robots checks.
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const images = await load("lib/domain/news-image.ts");
const news = await load("lib/domain/news.ts", images);

/** A PNG header of the given pixel size (enough for the photo check). */
const png = (w, h) => {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
};

test("photo sizes are read from JPEG, PNG and WebP headers", () => {
  assert.deepEqual(images.readImageInfo(png(1920, 1080)), {
    type: "image/png",
    width: 1920,
    height: 1080,
  });
  const jpeg = new Uint8Array(40);
  jpeg.set([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x07, 0x80,
  ]);
  assert.deepEqual(images.readImageInfo(jpeg), { type: "image/jpeg", width: 1920, height: 1080 });
  const webp = new Uint8Array(40);
  webp.set([
    ...Buffer.from("RIFF"),
    0,
    0,
    0,
    0,
    ...Buffer.from("WEBPVP8X"),
    10,
    0,
    0,
    0,
    0,
    0,
    0,
    0,
    0x7f,
    0x07,
    0x00,
    0x37,
    0x04,
    0x00,
  ]);
  assert.deepEqual(images.readImageInfo(webp), { type: "image/webp", width: 1920, height: 1080 });
  assert.equal(images.heroProblem({ type: "image/jpeg", width: 2000, height: 1125 }, 900000), null);
  assert.match(
    images.heroProblem({ type: "image/jpeg", width: 1200, height: 1600 }, 900000),
    /landscape/,
  );
});

test("public feed exposes only public fields and the canonical tngo.tv URL", () => {
  const item = news.toFeedItem({
    slug: "monday-muse-2026-10-12",
    series: "monday-muse",
    headline: "H",
    blurb: "B",
    leadStory: "L",
    editionDate: "2026-10-12",
    heroImageUrl: null,
    heroImageKey: null,
    imageAlt: "",
    imageCredit: "",
    publishedAt: "2026-10-12T04:00:00.000Z",
    updatedAt: "x",
    bodyJson: "[]",
  });
  assert.deepEqual(Object.keys(item).sort(), [
    "blurb",
    "editionDate",
    "headline",
    "image",
    "leadStory",
    "publishedAt",
    "section",
    "series",
    "slug",
    "subCategory",
    "url",
  ]);
  assert.equal(item.url, "https://tngo.tv/news/monday-muse-2026-10-12");
  assert.equal(item.image, null);
});

test("indexing: only /news on tngo.tv; lookalike hosts and the rest of the site stay noindex", () => {
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/news"), true);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/news/monday-muse-2026-10-12"), true);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/news/rss.xml"), true);
  for (const host of [
    "www.tngo.tv",
    "tngo.tv.evil.example",
    "evil.tngo.tv",
    "tngo-tv.zenas-capetown.chatgpt.site",
  ])
    assert.equal(news.isIndexableNewsPath(host, "/news/monday-muse-2026-10-12"), false, host);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/watch"), false);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/newsletter"), false);
});

test("CORS allows the three partner sites for GET only, and RSS is escaped", () => {
  for (const origin of [
    "https://customnation.co.za",
    "https://www.customnation.co.za",
    "https://shotbonus.com",
    "https://ammosync.com",
  ]) {
    const h = news.newsCorsHeaders(origin);
    assert.equal(h["access-control-allow-origin"], origin);
    assert.equal(h["access-control-allow-methods"], "GET, OPTIONS");
    assert.equal(h["cache-control"], "public, max-age=300");
  }
  assert.equal(
    news.newsCorsHeaders("https://evil.example")["access-control-allow-origin"],
    undefined,
  );
  const rss = news.buildNewsRss([
    {
      slug: "a",
      series: "monday-muse",
      headline: "Guns & <Gear>",
      blurb: "x",
      leadStory: "",
      editionDate: "2026-10-12",
      url: "https://tngo.tv/news/a",
      image: null,
      publishedAt: "2026-10-12T04:00:00Z",
    },
  ]);
  assert.match(rss, /Guns &amp; &lt;Gear&gt;/);
  assert.match(rss, /<rss version="2.0"/);
});

test("worker: scheduled cron handler and host-based indexing without Notion sync", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /NOTION_TOKEN|syncNewsFromNotion|triggersNewsSync/);
  assert.match(worker, /async scheduled\(/);
  assert.match(
    worker,
    /if \(!indexablePublicRequest\(url\.hostname, url\.pathname, env\.TNGO_PUBLIC_INDEXING_ENABLED\)\)\s+headers\.set\("x-robots-tag"/,
  );
});

test("series: four series in News display order, Sport sponsored by ShotBonus.com, slugs carry the series prefix", () => {
  assert.deepEqual(
    news.NEWS_SERIES.map((s) => s.id),
    ["sport", "monday-muse", "industry-watch", "brand-spotlight"],
  );
  assert.equal(news.seriesTitle("sport"), "TNGO Sport News sponsored by ShotBonus.com");
  assert.equal(news.seriesTitle("monday-muse"), "TNGO Monday MUSE");
  assert.equal(
    news.seriesSlug("", "sport", "2026-10-21"),
    "sport-2026-10-21",
    "an empty slug becomes prefix-date",
  );
  assert.equal(
    news.seriesSlug("prs-finale", "sport", "2026-10-21"),
    "sport-prs-finale",
    "the prefix is added",
  );
  assert.equal(
    news.seriesSlug("sport-2026-10-21", "sport", "2026-10-21"),
    "sport-2026-10-21",
    "never doubled",
  );
  assert.equal(
    news.seriesSlug("monday-muse-2026-10-12", "monday-muse", "2026-10-12"),
    "monday-muse-2026-10-12",
    "existing Monday MUSE slugs are unchanged",
  );
  assert.match(
    news.NEWS_RSS_DESCRIPTION,
    /^TNGO Sport News sponsored by ShotBonus\.com, TNGO Monday MUSE, TNGO Industry Watch and TNGO Brand Spotlight:/,
  );
  const rss = news.buildNewsRss([
    {
      slug: "sport-a",
      series: "sport",
      headline: "H",
      blurb: "x",
      leadStory: "",
      editionDate: "2026-10-21",
      url: "https://tngo.tv/news/sport-a",
      image: null,
      publishedAt: "2026-10-21T04:00:00Z",
    },
  ]);
  assert.match(rss, /<category>TNGO Sport News sponsored by ShotBonus\.com<\/category>/);
});
