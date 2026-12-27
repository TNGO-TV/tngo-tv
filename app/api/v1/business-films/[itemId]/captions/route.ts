import { getD1 } from "../../../../../../db";
import { getPublicBusinessPlayback } from "../../../../../../lib/server/public-business-film";
type Context = { params: Promise<{ itemId: string }> };

async function captionDigest(vtt: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(vtt));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function GET(request: Request, context: Context) {
  const film = await getPublicBusinessPlayback((await context.params).itemId);
  const baseHeaders: Record<string, string> = {
    "cache-control": "no-store",
    "content-type": "text/vtt; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'",
  };
  if (!film) return new Response(null, { status: 404, headers: baseHeaders });
  // Caption storage is supplied by T2-G. An absent migration remains a safe 404.
  let row: {
    vtt: string;
    assetId: string;
    version: number;
    language: string | null;
    vttSha256: string | null;
  } | null = null;
  try {
    row = await getD1()
      .prepare(
        "SELECT vtt, asset_id AS assetId, version, language, vtt_sha256 AS vttSha256 FROM studio_media_captions WHERE media_id=? AND organization_id='org_tngo' AND asset_id=? AND status='ready'",
      )
      .bind(film.id, film.assetId)
      .first();
  } catch {
    return new Response(null, { status: 404, headers: baseHeaders });
  }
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
