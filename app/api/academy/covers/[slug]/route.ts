import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const course = await getD1()
    .prepare(
      "SELECT cover_key FROM courses WHERE slug=? AND organization_id='org_tngo' AND status='published'",
    )
    .bind((await context.params).slug)
    .first<{ cover_key: string | null }>();
  if (!course?.cover_key) return new Response(null, { status: 404 });
  const image = await env.BUCKET.get(course.cover_key);
  if (!image) return new Response(null, { status: 404 });
  return new Response(image.body, {
    headers: {
      "content-type": image.httpMetadata?.contentType ?? "image/webp",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
