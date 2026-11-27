import { env } from "cloudflare:workers";
import { listNewsArticles } from "../../../lib/server/news";
import {
  buildNewsRss,
  newsCorsHeaders,
  toFeedItem,
} from "../../../lib/domain/news";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const articles = await listNewsArticles({ limit: 20 });
  const items = articles.map(toFeedItem);
  const enclosures = new Map<string, { type: string; length: number }>();
  await Promise.all(
    articles.map(async (article, i) => {
      if (!article.heroImageKey || !items[i].image) return;
      const stored = await env.BUCKET.head("news/hero/" + article.heroImageKey);
      if (stored)
        enclosures.set(article.slug, {
          type: stored.httpMetadata?.contentType ?? "image/jpeg",
          length: stored.size,
        });
    }),
  );
  return new Response(buildNewsRss(items, enclosures), {
    headers: {
      ...newsCorsHeaders(request.headers.get("origin")),
      "content-type": "application/rss+xml; charset=utf-8",
    },
  });
}

export function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: newsCorsHeaders(request.headers.get("origin")),
  });
}
