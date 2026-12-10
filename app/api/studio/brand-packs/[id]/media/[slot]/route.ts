import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../../../db";
import { requireStudioOwner } from "../../../../../../../lib/server/studio";
import { logError } from "../../../../../../../lib/server/log";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; slot: string }> },
) {
  try {
    const auth = await requireStudioOwner(request, { sameOrigin: false });
    if (auth.response) return auth.response;
    const { id, slot } = await params;
    if (slot !== "banner" && slot !== "logo" && slot !== "mark") {
      return Response.json({ error: "INVALID_SLOT" }, { status: 400 });
    }
    const column = slot === "banner" ? "banner_key" : slot === "logo" ? "logo_key" : "mark_key";
    const row = await getD1()
      .withSession("first-primary")
      .prepare(`SELECT ${column} AS media_key, slug FROM brand_onboarding_packs WHERE id=?`)
      .bind(id)
      .first<{ media_key: string | null; slug: string }>();
    if (!row?.media_key) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    const object = await env.BUCKET.get(row.media_key);
    if (!object) return Response.json({ error: "NOT_FOUND" }, { status: 404 });
    const download = new URL(request.url).searchParams.get("download") === "1";
    const ext = row.media_key.split(".").pop() || "webp";
    return new Response(object.body, {
      headers: {
        "content-type": object.httpMetadata?.contentType ?? "image/webp",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
        ...(download
          ? { "content-disposition": `attachment; filename="${row.slug}-${slot}.${ext}"` }
          : {}),
      },
    });
  } catch (error) {
    logError("studio.brand_packs.media", error, { request, status: 500 });
    return Response.json({ error: "UNAVAILABLE" }, { status: 500 });
  }
}
