import { getLatestHeadlineArticle } from "../../../../../lib/server/news";
import { newsCorsHeaders, toFeedItem } from "../../../../../lib/domain/news";

export const dynamic = "force-dynamic";

/** The Monday card: the newest Monday MUSE edition, read by Custom Nation, Shot Bonus and AmmoSync. */
export async function GET(request: Request) {
  const cors = newsCorsHeaders(request.headers.get("origin"));
  const latest = await getLatestHeadlineArticle();
  if (!latest)
    return Response.json(
      { error: "NO_EDITION", message: "No edition has been published yet." },
      { status: 404, headers: { ...cors, "cache-control": "public, max-age=60" } },
    );
  return Response.json(toFeedItem(latest), { headers: cors });
}

export function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: newsCorsHeaders(request.headers.get("origin")),
  });
}
