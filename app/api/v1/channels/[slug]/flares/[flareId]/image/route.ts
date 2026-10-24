import { watchImageResponse } from "../../../../../../../../lib/server/watch-image";
import { flareImage } from "../../../../../../../../lib/server/brand-flares";
import { getMediaBucket } from "../../../../../../../../lib/server/storage";

export async function GET(request: Request, context: { params: Promise<{ slug: string; flareId: string }> }) {
  const { slug, flareId } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !/^flare_[a-f0-9]{32}$/.test(flareId)) {
    return new Response("Not found", { status: 404 });
  }
  const row = await flareImage(slug, flareId);
  if (!row) return new Response("Not found", { status: 404 });
  const object = await getMediaBucket().get(row.imageKey);
  if (!object) return new Response("Not found", { status: 404 });
  const width = Number(new URL(request.url).searchParams.get("width"));
  if ([400, 800, 1280].includes(width)) return watchImageResponse(object.body, object.httpMetadata?.contentType || "image/jpeg", request, width);
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType || "image/jpeg",
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}
