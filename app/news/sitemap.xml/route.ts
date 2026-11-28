import { getD1 } from "../../../db";
import { canonicalArticleUrl } from "../../../lib/domain/news";
import { readPublishedNews } from "../../../lib/server/news";

export const dynamic = "force-dynamic";
export async function GET() {
  const rows = (
    await readPublishedNews((table) =>
      getD1()
        .prepare(
          `SELECT slug, headline, published_at AS publishedAt FROM ${table}
    WHERE julianday(published_at) >= julianday('now','-2 days') ORDER BY published_at DESC LIMIT 1000`,
        )
        .all<{ slug: string; headline: string; publishedAt: string }>(),
    )
  ).results;
  const escape = (s: string) =>
    s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const urls = rows.map(
    (r) =>
      `<url><loc>${canonicalArticleUrl(r.slug)}</loc><news:news><news:publication><news:name>TNGO News</news:name><news:language>en</news:language></news:publication><news:publication_date>${escape(r.publishedAt)}</news:publication_date><news:title>${escape(r.headline)}</news:title></news:news></url>`,
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/css" href="/news/sitemap.css"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">${urls.join("")}</urlset>`,
    { headers: { "content-type": "application/xml; charset=utf-8" } },
  );
}
