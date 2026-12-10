import { getD1 } from "../../../../../../db";
import { logError } from "../../../../../../lib/server/log";
import { createMuxApi, muxCredentials } from "../../../../../../lib/server/mux-api";
import {
  muxSignedHlsUrl,
  muxSigningKey,
  signMuxPlaybackToken,
} from "../../../../../../lib/server/mux-playback";
import { apiError } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

export async function POST(request: Request, context: { params: Promise<{ eventId: string }> }) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const { eventId } = await context.params;
  try {
    const event = await getD1()
      .prepare(
        `SELECT provider_input_id AS inputId, status FROM broadcast_events
       WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = 'channel_tngo_originals'`,
      )
      .bind(eventId)
      .first<{ inputId: string | null; status: string }>();
    if (!event?.inputId || !["forwarding", "stopped"].includes(event.status))
      return apiError("BROADCAST_PLAYBACK_UNAVAILABLE", "Broadcast playback is unavailable.", 409);
    const api = createMuxApi(muxCredentials());
    const stream = await api.getLiveStream(event.inputId);
    let playbackIds = stream.playback_ids;
    if (event.status === "stopped") {
      // Mux appends each completed encoder session to this event’s dedicated input.
      const assetId = stream.recent_asset_ids?.at(-1);
      if (!assetId)
        return apiError("BROADCAST_RECORDING_PENDING", "The recording is unavailable.", 409);
      const asset = await api.getAsset(assetId);
      if (asset.status !== "ready")
        return apiError("BROADCAST_RECORDING_PENDING", "The recording is unavailable.", 409);
      playbackIds = asset.playback_ids;
    } else if (stream.status !== "active") {
      return apiError("BROADCAST_ENCODER_IDLE", "Waiting for the encoder.", 409);
    }
    const playbackId = playbackIds?.find((item) => item.policy === "signed")?.id;
    const key = muxSigningKey();
    if (!playbackId || !key)
      return apiError("BROADCAST_PLAYBACK_UNAVAILABLE", "Signed playback is unavailable.", 503);
    const manifestUrl = muxSignedHlsUrl(playbackId, await signMuxPlaybackToken(playbackId, key));
    return Response.json({ manifestUrl }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    logError("broadcast.playback", error, { request, status: 502 });
    return apiError("BROADCAST_PLAYBACK_UNAVAILABLE", "Broadcast playback is unavailable.", 502);
  }
}
