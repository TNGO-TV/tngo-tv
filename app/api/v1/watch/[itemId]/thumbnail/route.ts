import { logError } from "../../../../../../lib/server/log";
import { watchImageResponse } from "../../../../../../lib/server/watch-image";
import { getD1 } from "../../../../../../db";
import { getPublicWatchFilm } from "../../../../../../lib/server/public-watch-film";
import {
  muxPlaybackIdFor,
  muxSigningKey,
  signMuxPlaybackToken,
} from "../../../../../../lib/server/mux-playback";

/** Recheck publication on every request, including an old poster URL after withdrawal. */
export async function GET(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
  try {
    const { itemId } = await context.params;
    const film = await getPublicWatchFilm(itemId);
    if (!film?.thumbnailPath) return new Response(null, { status: 404, headers });
    if (
      new URL(request.url).searchParams.get("v") !==
      new URL(film.thumbnailPath, request.url).searchParams.get("v")
    )
      return new Response(null, { status: 404, headers });
    const db = getD1();
    const asset = await db
      .prepare(
        "SELECT m.archive_asset_id AS assetId,a.video_provider AS provider FROM official_channel_media m JOIN media_assets a ON a.id=m.archive_asset_id AND a.organization_id=m.organization_id WHERE m.id=? AND m.organization_id='org_tngo'",
      )
      .bind(itemId)
      .first<{ assetId: string; provider: string }>();
    if (!asset) return new Response(null, { status: 404, headers });
    const requested = Number(new URL(request.url).searchParams.get("width") ?? 1280);
    const width = [400, 640, 800, 1280, 1920].includes(requested) ? requested : 1280;
    const playbackId = asset.provider === "mux" ? await muxPlaybackIdFor(db, asset.assetId) : null,
      key = muxSigningKey();
    if (!playbackId || !key) return new Response(null, { status: 404, headers });
    // A quarter of the way in, like the brand-page cards: skips black openers and title cards.
    const time = film.durationMs ? Math.round(film.durationMs / 400) / 10 : undefined;
    const token = await signMuxPlaybackToken(playbackId, key, "t", Date.now(), {
      width,
      fit_mode: "preserve",
      ...(time ? { time } : {}),
    });
    const url = `https://image.mux.com/${playbackId}/thumbnail.webp?token=${encodeURIComponent(token)}`;
    const response = await fetch(url);
    if (!response.ok || !response.headers.get("content-type")?.startsWith("image/"))
      return new Response(null, { status: 502, headers });
    return await watchImageResponse(
      response.body!,
      response.headers.get("content-type")!,
      request,
      width,
    );
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.watch.thumbnail", error, { request, status: 503 });
    }

    return new Response(null, { status: 503, headers });
  }
}
