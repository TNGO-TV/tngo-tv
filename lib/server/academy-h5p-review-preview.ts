import { getD1 } from "../../db";
import { studioScope } from "./academy-d1-studio";
import { AcademyStudioInputError, type AcademyStudioPrincipal } from "./academy-studio";
import { academyH5pRelease } from "./academy-h5p-release";
import { withVideoSubmitScreen } from "./academy-h5p-assessment";
import { h5pAssetResponse } from "./academy-h5p-assets";
import { h5pFilePath } from "./academy-h5p-content-storage";
import { muxSigningKey, signMuxPlaybackToken, muxSignedHlsUrl } from "./mux-playback";
export async function h5pReviewPreview(
  request: Request,
  bucket: R2Bucket,
  principal: AcademyStudioPrincipal,
  id: string,
  parts: string[],
) {
  if (!principal.isOwner)
    throw new AcademyStudioInputError(
      "ACADEMY_H5P_REVIEW_REQUIRED",
      "Only a TNGO owner can perform the illegal-content check.",
      403,
    );
  const draft = await getD1()
    .prepare(
      `SELECT * FROM academy_h5p_drafts WHERE id=? AND organization_id=? AND release_id=? AND closed_at IS NULL AND expires_at>CURRENT_TIMESTAMP`,
    )
    .bind(id, principal.organizationId, academyH5pRelease.id)
    .first<{ course_id: string; lesson_id: string; submitted_etag: string | null }>();
  if (!draft) return new Response(null, { status: 404 });
  await studioScope(principal, draft.course_id);
  const prefix = `academy/h5p/${principal.organizationId}/${draft.course_id}/${draft.lesson_id}/${id}/`;
  const object = await bucket.get(prefix + "manifest.json");
  if (!object || object.size > 2 * 1024 * 1024) return new Response(null, { status: 404 });
  if (object.etag !== draft.submitted_etag)
    return Response.json({ message: "The saved lesson is awaiting submission." }, { status: 409 });
  if (parts.length === 1 && parts[0] === "player")
    return new Response(null, {
      status: 302,
      headers: {
        location: `/api/academy-studio/h5p/${id}/review-preview/${object.etag}/player`,
        "cache-control": "private, no-store",
      },
    });
  if (parts[0] !== object.etag)
    return Response.json(
      { message: "The saved lesson changed. Reopen the review." },
      { status: 409, headers: { "cache-control": "private, no-store" } },
    );
  const action = parts.slice(1).join("/"),
    base = `/api/academy-studio/h5p/${id}/review-preview/${object.etag}`;
  const data = await object.json<{ metadata: Record<string, unknown>; parameters: unknown }>();
  const json = (value: unknown) =>
    Response.json(value, {
      headers: { "cache-control": "private, no-store", etag: object.httpEtag },
    });
  if (action === "h5p.json") return json(data.metadata);
  if (action === "content/content.json") {
    const media = await getD1()
      .prepare("SELECT mux_playback_id,duration_seconds FROM lessons WHERE id=? AND course_id=?")
      .bind(draft.lesson_id, draft.course_id)
      .first<{ mux_playback_id: string | null; duration_seconds: number }>();
    const key = muxSigningKey();
    const signed =
      media?.mux_playback_id && key
        ? muxSignedHlsUrl(
            media.mux_playback_id,
            await signMuxPlaybackToken(media.mux_playback_id, key),
          )
        : null;
    function replace(value: unknown): unknown {
      if (value === `https://tngo.tv/api/academy/h5p-video/${draft!.lesson_id}` && signed)
        return signed;
      return Array.isArray(value)
        ? value.map(replace)
        : value && typeof value === "object"
          ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, replace(entry)]))
          : value;
    }
    return json(replace(withVideoSubmitScreen(data.parameters, media?.duration_seconds ?? 0)));
  }
  if (parts[1] === "libraries") return h5pAssetResponse(request, bucket, parts.slice(1).join("/"));
  if (parts[1] === "content") {
    const file = parts.slice(2).join("/");
    h5pFilePath(file);
    const image = await bucket.get(prefix + "files/" + file);
    const extension = file.split(".").at(-1)?.toLowerCase(),
      mime =
        extension === "png"
          ? "image/png"
          : ["jpg", "jpeg"].includes(extension ?? "")
            ? "image/jpeg"
            : extension === "webp"
              ? "image/webp"
              : null;
    return image && mime
      ? new Response(image.body, {
          headers: {
            "content-type": mime,
            "cache-control": "private, no-store",
            "x-content-type-options": "nosniff",
          },
        })
      : new Response(null, { status: 404 });
  }
  if (action === "player")
    return new Response(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Review lesson | TNGO</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="stylesheet" href="/tngo-h5p/theme.css"><script src="/tngo-h5p/standalone/main.bundle.js"></script></head><body><main id="lesson" data-base="${base}" data-readonly="true" data-version="${object.etag}"></main><p id="lesson-status" role="status"></p><script src="/tngo-h5p/player.js"></script></body></html>`,
      { headers: { "content-type": "text/html", "cache-control": "private, no-store" } },
    );
  return new Response(null, { status: 404 });
}
