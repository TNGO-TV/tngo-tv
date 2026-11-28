import { getD1 } from "../../../../../../db";
import { getPublicBusinessPlayback } from "../../../../../../lib/server/public-business-film";
type Context = { params: Promise<{ itemId: string }> };
export async function GET(_request: Request, context: Context) {
  const film = await getPublicBusinessPlayback((await context.params).itemId);
  const headers = {
    "cache-control": "no-store",
    "content-type": "text/vtt; charset=utf-8",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'",
  };
  if (!film) return new Response(null, { status: 404, headers });
  // Caption storage is supplied by T2-G. An absent migration remains a safe 404.
  let row: { vtt: string } | null = null;
  try {
    row = await getD1()
      .prepare(
        "SELECT vtt FROM studio_media_captions WHERE media_id=? AND organization_id='org_tngo' AND asset_id=? AND status='ready'",
      )
      .bind(film.id, film.assetId)
      .first<{ vtt: string }>();
  } catch {
    return new Response(null, { status: 404, headers });
  }
  return new Response(row?.vtt ?? null, { status: row ? 200 : 404, headers });
}
