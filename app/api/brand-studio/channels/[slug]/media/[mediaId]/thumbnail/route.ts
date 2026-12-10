import { getD1 } from "../../../../../../../../db";
import { requireBrandChannel } from "../../../../../../../../lib/server/brand-studio";
import { logError } from "../../../../../../../../lib/server/log";
import {
  muxPlaybackIdFor,
  muxSigningKey,
  signMuxPlaybackToken,
} from "../../../../../../../../lib/server/mux-playback";

type RouteContext = { params: Promise<{ slug: string; mediaId: string }> };

/** Serves a signed Mux thumbnail for a channel's private or public video inside Channel Studio. */
export async function GET(request: Request, context: RouteContext) {
  const headers = { "cache-control": "private, max-age=300", "x-content-type-options": "nosniff" };
  try {
    const { slug, mediaId } = await context.params;
    const auth = await requireBrandChannel(request, slug);
    if (auth.response) return auth.response;
    const db = getD1();
    const row = await db
      .prepare(
        `
          SELECT m.archive_asset_id AS assetId,
                 m.duration_ms AS durationMs,
                 a.video_provider AS provider
          FROM official_channel_media m
          JOIN media_assets a
            ON a.id = m.archive_asset_id AND a.organization_id = m.organization_id
          WHERE m.id = ? AND m.channel_id = ? AND m.organization_id = 'org_tngo'
          LIMIT 1
        `,
      )
      .bind(mediaId, auth.channel.id)
      .first<{ assetId: string; durationMs: number | null; provider: string }>();
    if (!row || row.provider !== "mux") return new Response(null, { status: 404, headers });
    const playbackId = await muxPlaybackIdFor(db, row.assetId);
    const key = muxSigningKey();
    if (!playbackId || !key) return new Response(null, { status: 404, headers });
    const time = row.durationMs ? Math.round(row.durationMs / 400) / 10 : undefined;
    const token = await signMuxPlaybackToken(playbackId, key, "t", Date.now(), {
      width: 640,
      fit_mode: "preserve",
      ...(time ? { time } : {}),
    });
    const url = `https://image.mux.com/${playbackId}/thumbnail.webp?token=${encodeURIComponent(token)}`;
    const upstream = await fetch(url);
    if (!upstream.ok || !upstream.headers.get("content-type")?.startsWith("image/")) {
      return new Response(null, { status: 502, headers });
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...headers,
        "content-type": upstream.headers.get("content-type") ?? "image/webp",
      },
    });
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      !request?.signal?.aborted &&
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("studio.channel.media.thumbnail", error, { request, status: 503 });
    }
    return new Response(null, { status: 503, headers });
  }
}
