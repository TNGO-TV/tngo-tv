import { logError } from "../../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { BRAND_LOGO_WIDTHS } from "../../../../../../lib/domain/brand-presentation";
import { getPublishedBrandArtwork } from "../../../../../../lib/server/brand-public-profiles";
import { getMediaBucket } from "../../../../../../lib/server/storage";
import { readRetainedImage } from "../../../../../../lib/server/retained-image";
type ImagesBinding = {
  input(stream: ReadableStream): {
    transform(options: { width: number; fit: "scale-down" }): {
      output(options: { format: "image/webp"; quality: number }): Promise<{ response(): Response }>;
    };
  };
};
type Context = {
  params: Promise<{
    slug: string;
    slot: string;
  }>;
};
export async function GET(request: Request, context: Context) {
  const { slug, slot } = await context.params;
  const query = new URL(request.url).searchParams;
  const width = query.has("w") ? Number(query.get("w")) : undefined;
  if (
    width !== undefined &&
    (!BRAND_LOGO_WIDTHS.includes(width as (typeof BRAND_LOGO_WIDTHS)[number]) ||
      !["logo_on_dark", "logo_on_light", "compact_mark"].includes(slot))
  ) {
    return new Response(null, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const asset = await getPublishedBrandArtwork(slug, slot);
  if (!asset || (query.has("v") && query.get("v") !== asset.version))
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
      logError("public.brands.artwork", error, { request, status: 503 });
    }

    return Response.json(
      { error: "ARTWORK_UNAVAILABLE" },
      {
        status: 503,
        headers: { "cache-control": "no-store" },
      },
    );
  }
  if (width !== undefined) {
    // Reuse the application's Images binding; never proxy arbitrary sources or
    // transform unverified originals. An unavailable binding preserves the approved
    // original with its real MIME type; it is not counted as an optimized derivative.
    const images = (env as unknown as { IMAGES?: ImagesBinding }).IMAGES;
    if (images)
      try {
        const resized = (
          await images
            .input(new Response(object.bytes).body!)
            .transform({ width, fit: "scale-down" })
            .output({ format: "image/webp", quality: 90 })
        ).response();
        if (!resized.ok || resized.headers.get("content-type")?.split(";")[0] !== "image/webp")
          throw Error("ARTWORK_TRANSFORM_UNAVAILABLE");
        return new Response(resized.body, {
          headers: {
            "content-type": "image/webp",
            "cache-control": "public, max-age=0, must-revalidate",
            "x-content-type-options": "nosniff",
            etag: `"${asset.sha256}-webp-${width}-90"`,
          },
        });
      } catch (error) {
        const failure = error as { name?: string; status?: number } | null;
        if (
          !request?.signal?.aborted &&
          failure?.name !== "AbortError" &&
          !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
        ) {
          logError("public.brands.resize", error, { request, status: 503 });
        }

        return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
      }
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
