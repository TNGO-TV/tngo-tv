import { listNewsArticles } from "../../../lib/server/news";
import { buildNewsRss, newsCorsHeaders, toFeedItem } from "../../../lib/domain/news";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const articles = await listNewsArticles({ limit: 20 });
  return new Response(buildNewsRss(articles.map(toFeedItem)), {
    headers: { ...newsCorsHeaders(request.headers.get("origin")), "content-type": "application/rss+xml; charset=utf-8" },
  });
}

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: newsCorsHeaders(request.headers.get("origin")) });
}
