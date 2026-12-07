import { getD1 } from "../../db";
import { FREE_PREVIEW_MAX_MS, freeMediaKey, type FreeMediaKind } from "../domain/free-viewing";
import { BrandStudioInputError } from "./brand-studio";

/**
 * Trailers and teasers: a channel marks one of its own short videos as free for everyone. Free
 * viewers play these without using their daily allowance. Marking never publishes anything; the
 * video still needs its normal review and release to be seen.
 */
const KINDS: Record<string, FreeMediaKind> = {
  manufacturer: "official",
  creator: "creator",
  business: "business",
};

async function channelVideo(channelId: string, channelType: string, mediaId: string) {
  const kind = KINDS[channelType];
  if (!kind)
    throw new BrandStudioInputError(
      "FREE_PREVIEW_UNAVAILABLE",
      "This channel cannot mark trailers.",
      403,
    );
  const media = await getD1()
    .prepare(
      `SELECT id, duration_ms AS durationMs FROM official_channel_media
       WHERE id=? AND organization_id='org_tngo' AND channel_id=? AND media_kind='video' LIMIT 1`,
    )
    .bind(mediaId, channelId)
    .first<{ id: string; durationMs: number | null }>();
  if (!media)
    throw new BrandStudioInputError(
      "VIDEO_NOT_FOUND",
      "This video is outside the channel or is unavailable.",
      404,
    );
  return { key: freeMediaKey(kind, media.id), durationMs: media.durationMs };
}

export async function getFreePreview(channelId: string, channelType: string, mediaId: string) {
  const { key, durationMs } = await channelVideo(channelId, channelType, mediaId);
  const marked = await getD1()
    .prepare("SELECT marked_at AS markedAt FROM free_preview_media WHERE media_key=?")
    .bind(key)
    .first<{ markedAt: string }>();
  return {
    freePreview: Boolean(marked),
    eligible: typeof durationMs === "number" && durationMs > 0 && durationMs <= FREE_PREVIEW_MAX_MS,
  };
}

export async function setFreePreview(
  channelId: string,
  channelType: string,
  mediaId: string,
  actor: string,
  freePreview: unknown,
) {
  if (typeof freePreview !== "boolean")
    throw new BrandStudioInputError("FREE_PREVIEW_INVALID", "Choose whether this is a trailer.");
  const { key, durationMs } = await channelVideo(channelId, channelType, mediaId);
  const db = getD1();
  if (!freePreview) {
    await db.prepare("DELETE FROM free_preview_media WHERE media_key=?").bind(key).run();
    return getFreePreview(channelId, channelType, mediaId);
  }
  if (!(typeof durationMs === "number" && durationMs > 0 && durationMs <= FREE_PREVIEW_MAX_MS))
    throw new BrandStudioInputError(
      "FREE_PREVIEW_TOO_LONG",
      "Trailers and teasers must be processed and three minutes or shorter.",
      409,
    );
  await db
    .prepare(
      "INSERT INTO free_preview_media(media_key,marked_by,marked_at) VALUES(?,?,?) ON CONFLICT(media_key) DO NOTHING",
    )
    .bind(key, actor, new Date().toISOString())
    .run();
  return getFreePreview(channelId, channelType, mediaId);
}
