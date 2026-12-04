import { logError } from "../../../../../../lib/server/log";
import { getPublishedBusinessArtwork } from "../../../../../../lib/server/business-public-profiles";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { readRetainedImage } from "../../../../../../lib/server/retained-image";
type Context = {
  params: Promise<{
    slug: string;
    slot: string;
  }>;
};
export async function GET(request: Request, context: Context) {
  const { slug, slot } = await context.params;
  const asset = await getPublishedBusinessArtwork(slug, slot);
  if (!asset)
    return Response.json(
      {
        error: "ARTWORK_NOT_FOUND",
      },
      {
        status: 404,
        headers: {
          "cache-control": "no-store",
        },
      },
    );
  if (!["image/png", "image/jpeg", "image/webp"].includes(asset.mimeType))
    return Response.json(
      {
        error: "ARTWORK_NOT_FOUND",
      },
      {
        status: 404,
        headers: {
          "cache-control": "no-store",
        },
      },
    );
  let object;
  try {
    object = await readRetainedImage(getMediaBucket(), {
      key: asset.storageKey,
      byteSize: Number(asset.byteSize),
      sha256: asset.sha256,
      metadata: { organization: "org_tngo", channel: asset.channelId, slot, sha256: asset.sha256 },
    });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.business.artwork", error, { request, status: 503 });
    }

    return Response.json(
      { error: "ARTWORK_UNAVAILABLE" },
      {
        status: 503,
        headers: { "cache-control": "no-store" },
      },
    );
  }
  return new Response(object.bytes, {
    headers: {
      "cache-control": "no-store",
      "content-type": asset.mimeType,
      "content-length": String(object.size),
      "x-content-type-options": "nosniff",
      etag: object.httpEtag,
    },
  });
}
