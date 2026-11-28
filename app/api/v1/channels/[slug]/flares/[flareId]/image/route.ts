import { logError } from "../../../../../../../../lib/server/log";
import { watchImageResponse } from "../../../../../../../../lib/server/watch-image";
import { flareImage } from "../../../../../../../../lib/server/brand-flares";
import { getMediaBucket } from "../../../../../../../../lib/server/storage";
import { env } from "cloudflare:workers";
import { BRAND_IMAGE_WIDTHS } from "../../../../../../../../lib/domain/brand-presentation";
type ImagesBinding = {
  input(stream: ReadableStream): {
    transform(options: { width: number; fit: string }): {
      output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
    };
  };
};

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string; flareId: string }> },
) {
  const { slug, flareId } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !/^flare_[a-f0-9]{32}$/.test(flareId)) {
    return new Response("Not found", { status: 404 });
  }
  const row = await flareImage(slug, flareId);
  if (!row) return new Response("Not found", { status: 404 });
  const local = STATIC_FLARE.exec(row.imageKey);
  if (row.imageKey.startsWith("static:"))
    return local
      ? new Response(null, {
          status: 302,
          headers: {
            location: local[1],
            "cache-control": "public, max-age=300",
            "x-content-type-options": "nosniff",
          },
        })
      : new Response("Not found", { status: 404 });
  const width = Number(new URL(request.url).searchParams.get("w") || 0);
  if (width && !(BRAND_IMAGE_WIDTHS as readonly number[]).includes(width))
    return new Response(null, { status: 400 });
  const object = await getMediaBucket().get(row.imageKey);
  if (!object) return new Response("Not found", { status: 404 });
  const images = (env as unknown as { IMAGES?: ImagesBinding }).IMAGES;
  if (width && images) {
    try {
      const resized = (
        await images
          .input(object.body)
          .transform({ width, fit: "scale-down" })
          .output({ format: "image/webp", quality: 82 })
      ).response();
      return new Response(resized.body, {
        headers: {
          "content-type": "image/webp",
          "cache-control": "public, max-age=0, must-revalidate",
          "x-content-type-options": "nosniff",
        },
      });
    } catch (error) {
      const failure = error as { name?: string; status?: number } | null;
      if (
        !request?.signal?.aborted &&
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.flares.image", error, { request, status: 503 });
      }

      return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
    }
  }
  const watchWidth = Number(new URL(request.url).searchParams.get("width"));
  if ([400, 800, 1280].includes(watchWidth))
    return watchImageResponse(
      object.body,
      object.httpMetadata?.contentType || "image/jpeg",
      request,
      watchWidth,
    );
  return new Response(object.body, {
    headers: {
      "content-type": object.httpMetadata?.contentType || "image/jpeg",
      "cache-control": "public, max-age=0, must-revalidate",
      "x-content-type-options": "nosniff",
    },
  });
}

/** A Flare photo lives in the private bucket, or (for brand photos the site already ships, e.g.
 * the owner-approved welcome Flares) in the site's own brand folder: `static:/brands/<brand>/flares/<file>`,
 * which this route redirects to. */
const STATIC_FLARE =
  /^static:(\/brands\/(?:archon|hardy|pof|grayboe)\/flares\/[a-z0-9-]+\.(?:webp|jpg|png))$/;
