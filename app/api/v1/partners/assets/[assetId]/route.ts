import { getD1 } from "../../../../../../db";
import { apiError } from "../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../lib/server/storage";

type RouteContext = { params: Promise<{ assetId: string }> };

async function serve(request: Request, context: RouteContext, includeBody: boolean) {
  const { assetId } = await context.params;
  if (!/^asset_partner_[a-f0-9]{32}$/.test(assetId)) {
    return apiError("PARTNER_ASSET_NOT_FOUND", "The placement artwork was not found.", 404);
  }
  const now = new Date().toISOString();
  const asset = await getD1()
    .prepare(`
      SELECT DISTINCT ma.storage_key AS storageKey, ma.mime_type AS mimeType
      FROM media_assets ma
      JOIN partner_messages pm
        ON pm.desktop_asset_id = ma.id
       AND pm.organization_id = ma.organization_id
      WHERE ma.id = ?
        AND ma.organization_id = 'org_tngo'
        AND ma.kind = 'partner_banner_image'
        AND ma.status = 'ready'
        AND pm.status IN ('active', 'scheduled')
        AND pm.deleted_at IS NULL
        AND (pm.starts_at IS NULL OR pm.starts_at <= ?)
        AND (pm.ends_at IS NULL OR pm.ends_at > ?)
      LIMIT 1
    `)
    .bind(assetId, now, now)
    .first<{ storageKey: string | null; mimeType: string }>();
  if (!asset?.storageKey) {
    return apiError("PARTNER_ASSET_NOT_FOUND", "The placement artwork was not found.", 404);
  }

  const bucket = getMediaBucket();
  const object = includeBody
    ? await bucket.get(asset.storageKey)
    : await bucket.head(asset.storageKey);
  if (!object) return apiError("PARTNER_ASSET_NOT_FOUND", "The placement artwork was not found.", 404);

  const headers = new Headers({
    "cache-control": "private, max-age=900",
    "content-length": String(object.size),
    "content-type": asset.mimeType,
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  return new Response(includeBody ? (object as R2ObjectBody).body : null, { headers });
}

export function GET(request: Request, context: RouteContext) {
  return serve(request, context, true);
}

export function HEAD(request: Request, context: RouteContext) {
  return serve(request, context, false);
}
