import { getD1 } from "../../../../../../db";
import { getPublicWatchFilm } from "../../../../../../lib/server/public-watch-film";
type Context = { params: Promise<{ itemId: string }> };
export async function GET(_request: Request, context: Context) {
  const { itemId } = await context.params;
  const film = await getPublicWatchFilm(itemId);
  const headers = {
    "cache-control": "no-store",
    "content-type": "text/vtt; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'",
  };
  if (!film) return new Response(null, { status: 404, headers });
  const row = await getD1()
    .prepare(
      `SELECT captions.vtt FROM studio_media_captions captions JOIN official_channel_media media ON media.id=captions.media_id AND media.organization_id=captions.organization_id AND media.channel_id=captions.channel_id AND media.archive_asset_id=captions.asset_id JOIN channels channel ON channel.id=media.channel_id AND channel.organization_id=media.organization_id WHERE media.id=? AND captions.status='ready' AND channel.channel_type IN ('manufacturer','business') AND media.inclusion_status='included_public' AND media.release_status='public_preview'`,
    )
    .bind(itemId)
    .first<{ vtt: string }>();
  return new Response(row?.vtt ?? null, { status: row ? 200 : 404, headers });
}
