import { env } from "cloudflare:workers";
import { getNewsArticle } from "../../../../../lib/server/news";
import { articleBodyImageKey } from "../../../../../lib/domain/news";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; file: string }> },
) {
  const { slug, file } = await params;
  const article = await getNewsArticle(slug);
  const key = article && articleBodyImageKey(article, file);
  const object = key && (await env.BUCKET.get(key));
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, {
    headers: {
      "content-type": "image/webp",
      "cache-control": "private, no-cache",
    },
  });
}
