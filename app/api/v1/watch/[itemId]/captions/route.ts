import { getD1 } from "../../../../../../db";
import { getPublicWatchFilm } from "../../../../../../lib/server/public-watch-film";
type Context = { params: Promise<{ itemId: string }> };

async function captionDigest(vtt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(vtt));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function GET(request: Request, context: Context) {
  const { itemId } = await context.params;
  const film = await getPublicWatchFilm(itemId);
  const baseHeaders: Record<string, string> = {
    "cache-control": "no-store",
    "content-type": "text/vtt; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'",
  };
  if (!film) return new Response(null, { status: 404, headers: baseHeaders });
  const row = await getD1()
    .prepare(
      `SELECT captions.vtt, captions.asset_id AS assetId, captions.version, captions.language, captions.vtt_sha256 AS vttSha256
       FROM studio_media_captions captions
       JOIN official_channel_media media
         ON media.id=captions.media_id
        AND media.organization_id=captions.organization_id
        AND media.channel_id=captions.channel_id
        AND media.archive_asset_id=captions.asset_id
       JOIN channels channel
         ON channel.id=media.channel_id
        AND channel.organization_id=media.organization_id
       WHERE media.id=? AND captions.status='ready'
         AND channel.channel_type IN ('manufacturer','business')
         AND media.inclusion_status='included_public'
         AND media.release_status='public_preview'`,
    )
    .bind(itemId)
    .first<{
      vtt: string;
      assetId: string;
      version: number;
      language: string | null;
      vttSha256: string | null;
    }>();
  if (!row) return new Response(null, { status: 404, headers: baseHeaders });
  const digest = await captionDigest(row.vtt);
  if (row.vttSha256 && row.vttSha256 !== digest)
    return new Response(null, { status: 404, headers: baseHeaders });
  const language = row.language || "en";
  const params = new URL(request.url).searchParams;
  const reqAsset = params.get("asset");
  const reqRev = params.get("rev");
  const reqLang = params.get("lang");
  const reqSha = params.get("sha256");
  if (
    (reqAsset && reqAsset !== row.assetId) ||
    (reqRev && reqRev !== String(row.version)) ||
    (reqLang && reqLang.toLowerCase() !== language.toLowerCase()) ||
    (reqSha && reqSha !== digest)
  ) {
    return new Response(null, { status: 409, headers: baseHeaders });
  }
  return new Response(row.vtt, {
    status: 200,
    headers: {
      ...baseHeaders,
      etag: `"${digest}"`,
      "content-language": language,
      "x-tngo-caption-asset": row.assetId,
      "x-tngo-caption-revision": String(row.version),
      "x-tngo-caption-sha256": digest,
    },
  });
}
