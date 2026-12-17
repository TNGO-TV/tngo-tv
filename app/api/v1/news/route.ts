import { listNewsArticles } from "../../../../lib/server/news";
import { NEWS_SERIES, newsCorsHeaders, toFeedItem } from "../../../../lib/domain/news";

export const dynamic = "force-dynamic";

/** Public feed of published TNGO News, newest first. Optional ?series=monday-muse. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit") ?? "10");
  const series = url.searchParams.get("series") ?? undefined;
  const cors = newsCorsHeaders(request.headers.get("origin"));
  if (series && !NEWS_SERIES.some((s) => s.id === series))
    return Response.json([], { headers: cors });
  try {
    const articles = await listNewsArticles({
      limit: Number.isFinite(limit) ? limit : 10,
      series,
      cursor: url.searchParams.get("cursor"),
    });
    const headers = new Headers(cors);
    if (articles.nextCursor) {
      url.searchParams.set("cursor", articles.nextCursor);
      headers.set("Link", `<${url.pathname}${url.search}>; rel="next"`);
      headers.set("X-Next-Cursor", articles.nextCursor);
      headers.set("Access-Control-Expose-Headers", "Link, X-Next-Cursor");
    }
    return Response.json(articles.map(toFeedItem), { headers });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_CURSOR")
      return Response.json({ code: "INVALID_CURSOR" }, { status: 400, headers: cors });
    throw error;
  }
}

export function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: newsCorsHeaders(request.headers.get("origin")),
  });
}
