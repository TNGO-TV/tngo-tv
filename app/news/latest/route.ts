import { getLatestHeadlineArticle } from "../../../lib/server/news";
import { articlePath } from "../../../lib/domain/news";

export const dynamic = "force-dynamic";

/** Fixed link for WhatsApp bios and email footers: always the newest Monday MUSE. */
export async function GET(request: Request) {
  const latest = await getLatestHeadlineArticle().catch(() => null);
  const location = new URL(latest ? articlePath(latest.slug) : "/news", request.url);
  return new Response(null, {
    status: 302,
    headers: {
      location: location.toString(),
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}
