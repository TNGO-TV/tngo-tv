import { readRetainedImage } from "../../../../../lib/server/retained-image";
import { getD1 } from "../../../../../db";
import { apiError } from "../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../lib/server/storage";
import { requireStudioOwner } from "../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ assetId: string }> };

async function serve(request: Request, context: RouteContext, includeBody: boolean) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const { assetId } = await context.params;
  if (!/^asset_partner_[a-f0-9]{32}$/.test(assetId)) {
    return apiError("PARTNER_ASSET_NOT_FOUND", "The placement artwork was not found.", 404);
  }

  const asset = await getD1()
    .prepare(
      `
      SELECT storage_key AS storageKey, mime_type AS mimeType, byte_size AS byteSize, sha256
      FROM media_assets
      WHERE id = ? AND organization_id = ?
        AND kind = 'partner_banner_image' AND status = 'ready'
      LIMIT 1
    `,
    )
    .bind(assetId, auth.organizationId)
    .first<{ storageKey: string | null; mimeType: string; byteSize: number; sha256: string }>();
  if (!asset?.storageKey) {
    return apiError("PARTNER_ASSET_NOT_FOUND", "The placement artwork was not found.", 404);
  }

  const bucket = getMediaBucket();
  let object;
  try {
    object = await readRetainedImage(bucket, {
      key: asset.storageKey,
      byteSize: asset.byteSize,
      sha256: asset.sha256,
      metadata: {
        organization: auth.organizationId,
        purpose: "first_party_partner_message",
        sha256: asset.sha256,
      },
    });
  } catch {
    return apiError(
      "PARTNER_ASSET_NOT_FOUND",
      "The verified placement artwork was not found.",
      404,
    );
  }
  const headers = new Headers({
    "cache-control": "private, no-store",
    "content-length": String(object.size),
    "content-type": asset.mimeType,
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  return new Response(includeBody ? object.bytes : null, { headers });
}

export function GET(request: Request, context: RouteContext) {
  return serve(request, context, true);
}

export function HEAD(request: Request, context: RouteContext) {
  return serve(request, context, false);
}
