// TEST SITE ONLY: stores one clearly labelled layout sample in the test database
// (tngo-tv-test) so the article page, feed, RSS and SEO tags can be checked before any
// real edition is approved. It is placeholder text, not news, and never touches tngo.tv
// or Notion. Re-running replaces the same sample. Env: CLOUDFLARE_API_TOKEN.
import { readFile } from "node:fs/promises";
const TEST_D1 = "a0993dfe-58e8-4121-b29c-7c368e64c58c";
const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required");
const cf = async (path, body) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, { method: body ? "POST" : "GET", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await r.json(); if (!r.ok || json.success === false) throw new Error(`Cloudflare ${r.status} ${JSON.stringify(json.errors).slice(0, 200)}`); return json.result;
};
const account = (await cf("/accounts"))[0].id;
// Sample headline photo: TNGO's own 1920×1080 default artwork, stored like an imported photo.
const photo = await readFile(new URL("../../public/branding/tngo-news-default.jpg", import.meta.url));
const photoKey = "layout-test-monday-muse/0000000000000001.jpg";
const put = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/tngo-tv-test/objects/news/hero/${photoKey}`, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "image/jpeg" }, body: photo });
if (!put.ok) throw new Error(`R2 upload ${put.status} ${(await put.text()).slice(0, 200)}`);
const s = (t, extra = {}) => ({ t, ...extra });
const body = [
  { type: "p", spans: [s("5 October 2026 · Layout sample for the test site", { i: 1 })] },
  { type: "p", spans: [s("This is placeholder text used to check how a Monday MUSE edition looks on TNGO. It is not news and is shown only on the test site.")] },
  { type: "h2", spans: [s("News Headlines")] },
  { type: "h3", spans: [s("Sample story heading")] },
  { type: "p", spans: [s("The standfirst sits under each story heading in italics and summarises the story in one or two sentences.", { i: 1 })] },
  { type: "p", spans: [s("Place · Date · Type of source", { i: 1 })] },
  { type: "p", spans: [s("Body text with a "), s("source link", { href: "https://tngo.tv/news" }), s(" and "), s("bold", { b: 1 }), s(" words, the way the Newsroom writes them.")] },
  { type: "h3", spans: [s("Sources")] },
  { type: "ul", items: [[s("Example source title", { href: "https://tngo.tv/" }), s(", Publisher, date.")]] },
  { type: "h2", spans: [s("Editor’s note")] },
  { type: "p", spans: [s("Layout sample only.")] },
];
const sql = `INSERT INTO news_articles (slug, series, source_row_id, headline, blurb, lead_story, edition_date, hero_image_url, image_alt, image_credit, body_json, source_edited_at, published_at, updated_at, hero_image_key, hero_width, hero_height)
VALUES (?, 'monday-muse', 'test-layout-sample', ?, ?, ?, '2026-10-05', NULL, 'TNGO logo on black', 'TNGO', ?, NULL, ?, ?, '${photoKey}', 1920, 1080)
ON CONFLICT(slug) DO UPDATE SET body_json = excluded.body_json, updated_at = excluded.updated_at, hero_image_key = excluded.hero_image_key, hero_width = 1920, hero_height = 1080, image_alt = excluded.image_alt, image_credit = excluded.image_credit`;
const now = new Date().toISOString();
await cf(`/accounts/${account}/d1/database/${TEST_D1}/query`, { sql, params: [
  "layout-test-monday-muse", "Layout test — not a real edition", "A placeholder edition used to check the Monday MUSE page layout, feed and search tags on the test site.",
  "Sample story heading", JSON.stringify(body), now, now] });
console.log("NEWS_SAMPLE stored layout-test-monday-muse on the test site");
