import { articleBodyImageKey } from "../../../../../lib/domain/news";
import { env } from "cloudflare:workers";
import {
  newsroomRole,
  studioArticle,
} from "../../../../../lib/server/newsroom";
import { actorEmail, actorUserId } from "../../../../../lib/server/request";

export async function GET(request: Request) {
  if (!(await newsroomRole(actorEmail(request), actorUserId(request))))
    return new Response(null, { status: 403 });
  const article = await studioArticle(
    new URL(request.url).searchParams.get("slug") ?? "",
  );
  const bodyFile = new URL(request.url).searchParams.get("body");
  const key =
    article &&
    (bodyFile
      ? articleBodyImageKey(article, bodyFile)
      : article.heroImageKey && "news/hero/" + article.heroImageKey);
  const photo = key && (await env.BUCKET.get(key));
  if (!photo) return new Response(null, { status: 404 });
  return new Response(photo.body, {
    headers: {
      "content-type": photo.httpMetadata?.contentType ?? "image/webp",
      "cache-control": "private, no-store",
    },
  });
}
