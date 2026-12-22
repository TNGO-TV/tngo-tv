import { mobileArticle } from "../../../../../../lib/domain/mobile-article";
import { publicNewsArticle } from "../../../../../../lib/server/home-news";
import { logError } from "../../../../../../lib/server/log";
import { getNewsArticle } from "../../../../../../lib/server/news";
import { apiError } from "../../../../../../lib/server/request";

const headers = { "cache-control": "no-store", "referrer-policy": "no-referrer" };

/** One published article with its body, so the app can show it without opening the website. */
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  try {
    const article = /^[a-z0-9-]{1,160}$/.test(slug) ? await getNewsArticle(slug) : null;
    if (!article || !publicNewsArticle(article))
      return apiError("MOBILE_ARTICLE_NOT_FOUND", "This article is not available.", 404);
    return Response.json({ article: mobileArticle(article) }, { headers });
  } catch (error) {
    if (!request.signal?.aborted)
      logError("public.mobile.article", error, { request, status: 503 });
    return apiError("MOBILE_ARTICLE_UNAVAILABLE", "This article is temporarily unavailable.", 503);
  }
}
