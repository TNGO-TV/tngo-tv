import { getD1 } from "../../../../../../db";
import { publicHomepage } from "../../../../../../lib/server/homepage";
import { homepageAssetIds } from "../../../../../../lib/domain/homepage-validation";
import { getMediaBucket } from "../../../../../../lib/server/storage";
async function serve(context: { params: Promise<{ assetId: string }> }, body: boolean) {
  const { assetId } = await context.params;
  try {
    const content = await publicHomepage();
    const visible = { ...content, sections: content.sections.filter((s) => s.enabled) };
    if (
      !/^asset_partner_[a-f0-9]{32}$/.test(assetId) ||
      !homepageAssetIds(visible).includes(assetId)
    )
      return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
    const asset = await getD1()
      .prepare(
        "SELECT storage_key AS storageKey,mime_type AS mimeType FROM media_assets WHERE id=? AND organization_id='org_tngo' AND kind='partner_banner_image' AND status='ready'",
      )
      .bind(assetId)
      .first<{ storageKey: string; mimeType: string }>();
    if (!asset?.storageKey) return new Response(null, { status: 404 });
    const bucket = getMediaBucket(),
      object = body ? await bucket.get(asset.storageKey) : await bucket.head(asset.storageKey);
    if (!object) return new Response(null, { status: 404 });
    return new Response(body ? (object as R2ObjectBody).body : null, {
      headers: {
        "content-type": asset.mimeType,
        "content-length": String(object.size),
        "x-content-type-options": "nosniff",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
export function GET(_request: Request, context: { params: Promise<{ assetId: string }> }) {
  return serve(context, true);
}
export function HEAD(_request: Request, context: { params: Promise<{ assetId: string }> }) {
  return serve(context, false);
}
