// TNGO News (Monday MUSE): only Approved rows are imported, imports are idempotent,
// the live site writes back to Notion and the test site never does, the body keeps
// headings, italics, links and lists, private editorial sections are dropped, and
// only the news section of tngo.tv is indexable.
import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { load } from "./helpers/studios-fixture.mjs";

const images = await load("lib/domain/news-image.ts");
const news = await load("lib/domain/news.ts", images);
const sync = await load("lib/server/news-sync.ts", { ...news, ...images });

/** A PNG header of the given pixel size (enough for the photo check). */
const png = (w, h) => { const b = new Uint8Array(64); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };

const rt = (text, extra = {}) => ({ plain_text: text, href: extra.href ?? null, annotations: { italic: !!extra.italic, bold: !!extra.bold } });
const block = (type, parts, extra = {}) => ({ id: extra.id ?? crypto.randomUUID(), type, has_children: !!extra.children, [type]: { rich_text: parts } });

const PAGE = [
  block("heading_2", [rt("TNGO Monday MUSE")]),
  block("paragraph", [rt("12 October 2026 · Covering the week of 5–11 October 2026", { italic: true })]),
  block("paragraph", [rt("The first Monday MUSE looks back at a week…")]),
  block("heading_2", [rt("News Headlines")]),
  block("heading_3", [rt("Europe’s Ukraine funding is becoming an industrial policy")]),
  block("paragraph", [rt("A €1.24 billion disbursement…", { italic: true })]),
  block("paragraph", [rt("Brussels and Kyiv · 8 October 2026 · Official announcement", { italic: true })]),
  block("paragraph", [rt("The European Commission has disbursed €1.24 billion. "), rt("[1]", { href: "https://ec.europa.eu/commission/presscorner/detail/en/ip_26_2094" })]),
  block("heading_3", [rt("Sources")]),
  block("bulleted_list_item", [rt("Commission disburses €1.24 billion", { href: "https://ec.europa.eu/x" }), rt(", European Commission, 8 October 2026.")]),
  block("bulleted_list_item", [rt("Unsafe link", { href: "javascript:alert(1)" })]),
  block("heading_2", [rt("Internal notes")]),
  block("paragraph", [rt("Check the EOS figure with legal before approving.")]),
  block("heading_3", [rt("Still private")]),
  block("heading_2", [rt("Editor’s note")]),
  block("paragraph", [rt("The South African PRS result was not available.")]),
  block("heading_2", [rt("Sources")]),
  block("numbered_list_item", [rt("News — Europe and Ukraine: ", { bold: true }), rt("Commission", { href: "https://ec.europa.eu/y" })]),
  block("image", []),
];

test("an edition page becomes the article body with masthead removed and private sections dropped", () => {
  const body = news.notionBlocksToArticle(PAGE, { masthead: "TNGO Monday MUSE" });
  const text = JSON.stringify(body);
  assert.equal(body[0].type, "p", "masthead heading is not repeated in the body");
  assert.ok(body[0].spans[0].i, "the date line keeps its italics");
  assert.deepEqual(body.filter(b => b.type === "h2").map(b => news.plainText(b.spans)), ["News Headlines", "Editor’s note", "Sources"]);
  assert.doesNotMatch(text, /Internal notes|legal before approving|Still private/, "private editorial sections never publish");
  assert.match(text, /Brussels and Kyiv/, "the dateline is kept");
  assert.match(text, /ip_26_2094/, "every source link is kept");
  assert.doesNotMatch(text, /javascript:/, "unsafe links are stripped");
  const ul = body.find(b => b.type === "ul"); assert.equal(ul.items.length, 2);
  const ol = body.find(b => b.type === "ol"); assert.equal(ol.items[0][0].b, 1);
  assert.ok(!body.some(b => b.type === "image"), "images and embeds in the page body are not published");
});

const row = (status, extra = {}) => ({
  ...(extra.source ? { source: extra.source } : {}),
  id: extra.id ?? "3f7ba7f3-9662-8173-a642-fd6eac42cbd7", last_edited_time: "2026-10-12T01:45:00.000Z",
  properties: {
    Headline: { title: [rt(extra.headline ?? "Europe funds Ukraine's arms makers as SA's top court rules on hunting")] },
    Slug: { rich_text: [rt(extra.slug ?? "monday-muse-2026-10-12")] },
    Blurb: { rich_text: [rt("Europe backs Ukraine's defence industry…")] },
    "Lead story": { rich_text: [rt("Europe’s Ukraine funding is becoming an industrial policy")] },
    "Edition date": { date: { start: "2026-10-12" } },
    "Edition page": { url: extra.editionPage === undefined ? "https://app.notion.com/p/ac54a8ebc25647d09ae0b4fb03b2b13f" : extra.editionPage },
    ...(extra.series ? { Series: { select: { name: extra.series } } } : {}),
    "Hero image URL": { url: extra.hero ?? null },
    "Image alt text": { rich_text: extra.alt === "" ? [] : [rt("A rifle on a bipod at a long-range match")] },
    "Image credit": { rich_text: [rt("TNGO / photographer")] },
    "Hero image": { files: extra.noPhoto ? [] : [{ type: "file", file: { url: extra.photoUrl ?? "https://files.notion.test/hero-1920x1080.png" } }] },
    Status: { select: { name: status } },
  },
});

test("rows are validated before anything is published", () => {
  const ok = news.parseNewsRow(row("Approved"), "monday-muse");
  assert.equal(ok.ok, true); assert.equal(ok.fields.editionPageId, "ac54a8ebc25647d09ae0b4fb03b2b13f");
  assert.equal(news.parseNewsRow(row("Approved", { slug: "Monday MUSE!" }), "monday-muse").ok, false);
  assert.equal(news.parseNewsRow(row("Approved", { hero: "http://example.com/a.jpg" }), "monday-muse").ok, false);
});

function database() {
  const raw = new DatabaseSync(":memory:");
  return Promise.all(["0072_news_articles", "0073_news_hero_images", "0076_home_news_calendar"].map(f => readFile(new URL(`../drizzle/${f}.sql`, import.meta.url), "utf8"))).then(files => {
    for (const sql of files) raw.exec(sql);
    class S { constructor(q, a = []) { this.q = q; this.a = a; } bind(...a) { return new S(this.q, a); } async run() { return { meta: { changes: Number(raw.prepare(this.q).run(...this.a).changes) } }; } async first() { return raw.prepare(this.q).get(...this.a) ?? null; } }
    return { raw, db: { prepare: q => new S(q) } };
  });
}

const storedImages = [];
const storeImage = async (key, bytes, type) => { storedImages.push({ key, size: bytes.length, type }); };

const MUSE = "3f025575-9254-4084-ba96-81353f9b8b39";
function notion(rowsByStatus) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers?.authorization });
    if (url.includes("/data_sources/")) {
      const source = url.match(/data_sources\/([^/]+)\//)[1];
      const query = JSON.parse(init.body).filter;
      const [status, series] = query.and ?? [query];
      const wanted = status.or ? status.or.map(f => f.select.equals) : [status.select.equals];
      const results = rowsByStatus.filter(r => (r.source ?? MUSE) === source && wanted.includes(r.properties.Status.select.name)
        && (!series || r.properties[series.property]?.select?.name === series.select.equals));
      return Response.json({ results, has_more: false, next_cursor: null });
    }
    if (url.includes("/blocks/")) return Response.json({ results: PAGE, has_more: false, next_cursor: null });
    if (url.includes("/pages/") && init.method === "PATCH") return Response.json({ object: "page" });
    if (url.startsWith("https://files.notion.test/")) { const [w, h] = url.match(/(\d+)x(\d+)/).slice(1).map(Number); return new Response(png(w, h), { headers: { "content-type": "image/png" } }); }
    return Response.json({ message: "unexpected" }, { status: 400 });
  };
  return { calls, fetchImpl };
}

test("live import: only Approved rows, published by slug, written back to Notion, idempotent", async () => {
  const { raw, db } = await database();
  const rows = [row("Approved"), row("Draft", { id: "d1", slug: "monday-muse-2026-10-19" }), row("Hold", { id: "h1", slug: "monday-muse-2026-10-26" })];
  const { calls, fetchImpl } = notion(rows);
  const first = await sync.syncNewsFromNotion({ db, token: "secret_test", mode: "live", minIntervalSeconds: 900, fetchImpl, storeImage, now: () => new Date("2026-10-12T04:00:00Z") });
  assert.deepEqual(first.imported, ["monday-muse-2026-10-12"]);
  assert.equal(calls.find(c => c.url.includes(MUSE)).body.filter.select.equals, "Approved", "Notion is asked for Approved rows only");
  const patch = calls.find(c => c.method === "PATCH");
  assert.equal(patch.body.properties.Status.select.name, "Published");
  assert.deepEqual(patch.body.properties["Live URL"], { url: "https://tngo.tv/news/monday-muse-2026-10-12" });
  assert.match(storedImages.at(-1).key, /^news\/hero\/monday-muse-2026-10-12\/[0-9a-f]{16}\.png$/, "the photo is copied into TNGO storage");
  assert.equal(calls.find(c => c.url.startsWith("https://files.notion.test/")).auth, undefined, "the Notion key is never sent to the photo host");
  const saved = raw.prepare("SELECT hero_image_key k, hero_width w, hero_height h FROM news_articles").get();
  assert.deepEqual([saved.w, saved.h], [1920, 1080]); assert.ok(saved.k);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM news_articles").get().n, 1);
  assert.doesNotMatch(raw.prepare("SELECT body_json b FROM news_articles").get().b, /Internal notes/);

  // Within 15 minutes a second on-demand sync does nothing.
  const again = await sync.syncNewsFromNotion({ db, token: "secret_test", mode: "live", minIntervalSeconds: 900, fetchImpl, storeImage, now: () => new Date("2026-10-12T04:05:00Z") });
  assert.equal(again.ran, false);
  // Later, re-approving the same row updates the article and never duplicates it; first publication time is kept.
  const later = await sync.syncNewsFromNotion({ db, token: "secret_test", mode: "live", minIntervalSeconds: 900, fetchImpl, storeImage, now: () => new Date("2026-10-12T05:00:00Z") });
  assert.deepEqual(later.imported, ["monday-muse-2026-10-12"]);
  const stored = raw.prepare("SELECT COUNT(*) n, MIN(published_at) p, MAX(updated_at) u FROM news_articles").get();
  assert.deepEqual([stored.n, stored.p, stored.u], [1, "2026-10-12T04:00:00.000Z", "2026-10-12T05:00:00.000Z"]);
  raw.close();
});

test("test site imports read-only and never changes Notion", async () => {
  const { raw, db } = await database();
  const { calls, fetchImpl } = notion([row("Published"), row("Draft", { id: "d1", slug: "monday-muse-2026-10-19" })]);
  const result = await sync.syncNewsFromNotion({ db, token: "secret_test", mode: "test", minIntervalSeconds: 900, fetchImpl, storeImage });
  assert.deepEqual(result.imported, ["monday-muse-2026-10-12"]);
  assert.ok(!calls.some(c => c.method === "PATCH"), "no write-back from the test site");
  assert.ok(!JSON.stringify(calls.map(c => c.body)).includes("Draft"), "Draft rows are never requested");
  raw.close();
});

test("without a token nothing runs", async () => {
  const { raw, db } = await database();
  const result = await sync.syncNewsFromNotion({ db, token: "", mode: "live", minIntervalSeconds: 0, storeImage, fetchImpl: () => { throw Error("must not call Notion"); } });
  assert.equal(result.ran, false); raw.close();
});

test("photo standard: no photo, wrong shape or too small sends the row back to Hold with the reason", async () => {
  for (const [extra, reason] of [
    [{ noPhoto: true }, /Add the headline photo/],
    [{ photoUrl: "https://files.notion.test/square-1080x1080.png" }, /use a landscape photo/],
    [{ photoUrl: "https://files.notion.test/small-1280x720.png" }, /at least 1600×900/],
  ]) {
    const { raw, db } = await database();
    const { calls, fetchImpl } = notion([row("Approved", extra)]);
    const result = await sync.syncNewsFromNotion({ db, token: "secret_test", mode: "live", minIntervalSeconds: 0, fetchImpl, storeImage });
    assert.deepEqual(result.imported, []);
    const patch = calls.find(c => c.method === "PATCH");
    assert.equal(patch.body.properties.Status.select.name, "Hold");
    assert.match(patch.body.properties["Site notes"].rich_text[0].text.content, reason);
    assert.equal(raw.prepare("SELECT COUNT(*) n FROM news_articles").get().n, 0, "nothing is published without a valid photo");
    raw.close();
  }
});

test("photo sizes are read from JPEG, PNG and WebP headers", () => {
  assert.deepEqual(images.readImageInfo(png(1920, 1080)), { type: "image/png", width: 1920, height: 1080 });
  const jpeg = new Uint8Array(40); jpeg.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x07, 0x80]);
  assert.deepEqual(images.readImageInfo(jpeg), { type: "image/jpeg", width: 1920, height: 1080 });
  const webp = new Uint8Array(40); webp.set([...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8X"), 10, 0, 0, 0, 0, 0, 0, 0, 0x7f, 0x07, 0x00, 0x37, 0x04, 0x00]);
  assert.deepEqual(images.readImageInfo(webp), { type: "image/webp", width: 1920, height: 1080 });
  assert.equal(images.heroProblem({ type: "image/jpeg", width: 2000, height: 1125 }, 900000), null);
  assert.match(images.heroProblem({ type: "image/jpeg", width: 1200, height: 1600 }, 900000), /landscape/);
});

test("public feed exposes only public fields and the canonical tngo.tv URL", () => {
  const item = news.toFeedItem({ slug: "monday-muse-2026-10-12", series: "monday-muse", headline: "H", blurb: "B", leadStory: "L", editionDate: "2026-10-12", heroImageUrl: null, heroImageKey: null, imageAlt: "", imageCredit: "", publishedAt: "2026-10-12T04:00:00.000Z", updatedAt: "x", bodyJson: "[]" });
  assert.deepEqual(Object.keys(item).sort(), ["blurb", "editionDate", "headline", "image", "leadStory", "publishedAt", "section", "series", "slug", "subCategory", "url"]);
  assert.equal(item.url, "https://tngo.tv/news/monday-muse-2026-10-12"); assert.equal(item.image, null);
});

test("indexing: only /news on tngo.tv; the test site and the rest of the site stay noindex", () => {
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/news"), true);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/news/monday-muse-2026-10-12"), true);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/news/rss.xml"), true);
  assert.equal(news.isIndexableNewsPath("tngotv.com", "/news/monday-muse-2026-10-12"), false);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/watch"), false);
  assert.equal(news.isIndexableNewsPath("tngo.tv", "/newsletter"), false);
});

test("CORS allows the three partner sites for GET only, and RSS is escaped", () => {
  for (const origin of ["https://customnation.co.za", "https://www.customnation.co.za", "https://shotbonus.com", "https://ammosync.com"]) {
    const h = news.newsCorsHeaders(origin);
    assert.equal(h["access-control-allow-origin"], origin); assert.equal(h["access-control-allow-methods"], "GET, OPTIONS");
    assert.equal(h["cache-control"], "public, max-age=300");
  }
  assert.equal(news.newsCorsHeaders("https://evil.example")["access-control-allow-origin"], undefined);
  const rss = news.buildNewsRss([{ slug: "a", series: "monday-muse", headline: "Guns & <Gear>", blurb: "x", leadStory: "", editionDate: "2026-10-12", url: "https://tngo.tv/news/a", image: null, publishedAt: "2026-10-12T04:00:00Z" }]);
  assert.match(rss, /Guns &amp; &lt;Gear&gt;/); assert.match(rss, /<rss version="2.0"/);
});

test("worker: background sync on news requests, cron handler, and host-based indexing", async () => {
  const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");
  assert.match(worker, /triggersNewsSync\(url\.pathname\)\) ctx\.waitUntil\(syncNews\(env, 15 \* 60\)\)/);
  assert.match(worker, /async scheduled\(/);
  assert.match(worker, /if \(!isIndexableNewsPath\(url\.hostname, url\.pathname\)\) headers\.set\("x-robots-tag"/);
  assert.equal(sync.triggersNewsSync("/news"), true); assert.equal(sync.triggersNewsSync("/api/v1/news/latest"), true);
  assert.equal(sync.triggersNewsSync("/newsletter"), false);
  const importRoute = await readFile(new URL("../app/api/studio/news/import/route.ts", import.meta.url), "utf8");
  assert.match(importRoute, /requireStudioOwner\(request, \{ sameOrigin: true \}\)/, "Import now is owner-only");
});

test("series: four series in News display order, Sport sponsored by ShotBonus.com, slugs carry the series prefix", () => {
  assert.deepEqual(news.NEWS_SERIES.map(s => s.id), ["sport", "monday-muse", "industry-watch", "brand-spotlight"]);
  assert.equal(news.seriesTitle("sport"), "TNGO Sport News sponsored by ShotBonus.com");
  assert.equal(news.seriesTitle("monday-muse"), "TNGO Monday MUSE");
  for (const s of news.NEWS_SERIES.filter(s => s.id !== "monday-muse")) assert.deepEqual(s.source.select, { property: "Series", equals: { "industry-watch": "Industry Watch", "brand-spotlight": "Brand Spotlight", sport: "Sport" }[s.id] });
  assert.equal(news.seriesSlug("", "sport", "2026-10-21"), "sport-2026-10-21", "an empty slug becomes prefix-date");
  assert.equal(news.seriesSlug("prs-finale", "sport", "2026-10-21"), "sport-prs-finale", "the prefix is added");
  assert.equal(news.seriesSlug("sport-2026-10-21", "sport", "2026-10-21"), "sport-2026-10-21", "never doubled");
  assert.equal(news.seriesSlug("monday-muse-2026-10-12", "monday-muse", "2026-10-12"), "monday-muse-2026-10-12", "existing Monday MUSE slugs are unchanged");
  assert.match(news.NEWS_RSS_DESCRIPTION, /^TNGO Sport News sponsored by ShotBonus\.com, TNGO Monday MUSE, TNGO Industry Watch and TNGO Brand Spotlight:/);
  const rss = news.buildNewsRss([{ slug: "sport-a", series: "sport", headline: "H", blurb: "x", leadStory: "", editionDate: "2026-10-21", url: "https://tngo.tv/news/sport-a", image: null, publishedAt: "2026-10-21T04:00:00Z" }]);
  assert.match(rss, /<category>TNGO Sport News sponsored by ShotBonus\.com<\/category>/);
});

test("series: with no Edition page the row's own page is the article body", () => {
  const parsed = news.parseNewsRow(row("Approved", { editionPage: null, slug: "", series: "Sport" }), "sport");
  assert.equal(parsed.ok, true);
  assert.equal(parsed.fields.editionPageId, "3f7ba7f396628173a642fd6eac42cbd7");
  assert.equal(parsed.fields.bodyFromRow, true);
  assert.equal(parsed.fields.slug, "sport-2026-10-12");
  assert.equal(news.parseNewsRow(row("Approved"), "monday-muse").fields.bodyFromRow, false);
});

test("series: only Approved rows of the matching Series are imported from the shared database", async () => {
  const { raw, db } = await database();
  const SERIES = news.NEWS_SERIES_DATA_SOURCE;
  const { calls, fetchImpl } = notion([
    row("Approved"),
    row("Approved", { source: SERIES, id: "3f7ba7f3-9662-8173-a642-fd6eac42cb01", slug: "", series: "Sport", editionPage: null }),
    row("Approved", { source: SERIES, id: "3f7ba7f3-9662-8173-a642-fd6eac42cb02", slug: "industry-watch-2026-10-12", series: "Industry Watch" }),
    row("Draft", { source: SERIES, id: "3f7ba7f3-9662-8173-a642-fd6eac42cb03", slug: "", series: "Sport" }),
  ]);
  const result = await sync.syncNewsFromNotion({ db, token: "secret_test", mode: "live", minIntervalSeconds: 0, fetchImpl, storeImage, now: () => new Date("2026-10-21T04:00:00Z") });
  assert.deepEqual(result.imported.sort(), ["industry-watch-2026-10-12", "monday-muse-2026-10-12", "sport-2026-10-12"]);
  const queries = calls.filter(c => c.url.includes("/data_sources/"));
  assert.equal(queries.length, 4);
  for (const q of queries.filter(q => !q.url.includes(MUSE))) { assert.equal(q.body.filter.and[0].select.equals, "Approved"); assert.equal(q.body.filter.and[1].property, "Series"); }
  assert.ok(calls.some(c => c.url.includes("/blocks/3f7ba7f396628173a642fd6eac42cb01/children")), "the Sport row's own page is read for its body");
  assert.deepEqual(raw.prepare("SELECT series FROM news_articles ORDER BY series").all().map(r => r.series), ["industry-watch", "monday-muse", "sport"]);
  assert.ok(!calls.some(c => c.method === "PATCH" && c.url.includes("/pages/3f7ba7f3-9662-8173-a642-fd6eac42cb03")), "Draft rows are never touched");
  raw.close();
});
