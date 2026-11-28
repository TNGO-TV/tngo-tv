import { logError } from "../../../lib/server/log";
import { getLatestHeadlineArticle } from "../../../lib/server/news";
import { articlePath } from "../../../lib/domain/news";

export const dynamic = "force-dynamic";

/** Fixed link for WhatsApp bios and email footers: always the newest Monday MUSE. */
export async function GET(request: Request) {
  const latest = await getLatestHeadlineArticle().catch((error) => {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.news.latest", error, { request });
    }
    return null;
  });
  const location = new URL(latest ? articlePath(latest.slug) : "/news", request.url);
  return new Response(null, {
    status: 302,
    headers: {
      location: location.toString(),
      "cache-control": "public, max-age=0, must-revalidate",
    },
  });
}
