import { flareStudioImage } from "../../../../../../../../lib/server/brand-flares";
import { brandStudioError, requireBrandChannel } from "../../../../../../../../lib/server/brand-studio";
import { getMediaBucket } from "../../../../../../../../lib/server/storage";

export async function GET(request: Request, context: { params: Promise<{ slug: string; flareId: string }> }) {
  try {
    const { slug, flareId } = await context.params;
    const auth = await requireBrandChannel(request, slug, "brand_admin", { sameOrigin: true });
    if (auth.response) return auth.response;
    if (!/^flare_[a-f0-9]{32}$/.test(flareId)) return new Response("Not found", { status: 404 });
    const row = await flareStudioImage(auth.channel.id, flareId);
    if (!row) return new Response("Not found", { status: 404 });
    const object = await getMediaBucket().get(row.imageKey);
    if (!object) return new Response("Not found", { status: 404 });
    return new Response(object.body, {
      headers: {
        "content-type": object.httpMetadata?.contentType || "image/jpeg",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (reason) {
    return brandStudioError(reason);
  }
}
