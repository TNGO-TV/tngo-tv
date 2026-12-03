import { getD1 } from "../../db";
import { visibleHomeMedia, type HomeMediaRecord } from "../domain/home-editorial";
import {
  muxPlaybackConfigured,
  signMuxPlaybackToken,
  muxSignedHlsUrl,
  muxSigningKey,
} from "./mux-playback";

// A published slot grants homepage access to this exact, ready signed rendition.
const publishedSlots = `SELECT home.slot, home.image, home.width, home.height, home.title,
  home.alt, home.href, home.published, home.mux_playback_id AS muxPlaybackId,
  mux.playback_id AS signedPlaybackId
  FROM home_media home
  LEFT JOIN media_asset_mux_playback mux ON mux.playback_id = home.mux_playback_id
    AND mux.organization_id = 'org_tngo' AND mux.playback_policy = 'signed' AND mux.status = 'ready'
    AND EXISTS (SELECT 1 FROM verified_studio_video_slots source
      JOIN media_assets asset ON asset.id = source.asset_id
      WHERE source.asset_id = mux.asset_id AND source.organization_id = mux.organization_id
        AND source.provider_asset_id = mux.mux_asset_id AND asset.kind = 'video' AND asset.video_provider = 'mux'
        AND ABS(1.0 * source.width / source.height - 1.0 * home.width / NULLIF(home.height, 0)) < 0.002)
  WHERE home.published = 1`;

type Slot = HomeMediaRecord & { signedPlaybackId: string | null };

function projectSlot({ signedPlaybackId, muxPlaybackId, ...slot }: Slot): HomeMediaRecord[] {
  if (!muxPlaybackId) return visibleHomeMedia([{ ...slot, muxPlaybackId: null }]);
  if (
    !signedPlaybackId ||
    !/^[a-zA-Z0-9]{10,80}$/.test(signedPlaybackId) ||
    !muxPlaybackConfigured()
  )
    return [];
  return visibleHomeMedia([
    {
      ...slot,
      muxPlaybackId: null,
      playbackEndpoint: `/api/v1/homepage/slots/${encodeURIComponent(slot.slot)}/playback`,
    },
  ]);
}

export async function publishedHomeMedia(): Promise<HomeMediaRecord[]> {
  const { results } = await getD1().prepare(publishedSlots).all<Slot>();
  return results.flatMap(projectSlot);
}

export async function publishedHomePlayback(slot: string): Promise<string | null> {
  const row = await getD1()
    .prepare(publishedSlots + " AND home.slot = ?")
    .bind(slot)
    .first<Slot>();
  if (!row?.signedPlaybackId || !projectSlot(row).length) return null;
  const key = muxSigningKey();
  if (!key) return null;
  return muxSignedHlsUrl(
    row.signedPlaybackId,
    await signMuxPlaybackToken(row.signedPlaybackId, key),
  );
}
