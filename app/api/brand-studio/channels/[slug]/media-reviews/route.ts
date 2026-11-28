import { getD1 } from "../../../../../../db";
import { requireBrandChannel } from "../../../../../../lib/server/brand-studio";
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  const rows = await getD1()
    .prepare(
      `SELECT media.id,media.title,review.status,review.note,review.reviewed_at AS reviewedAt
    FROM studio_media_reviews review JOIN official_channel_media media ON media.id=review.media_id AND media.organization_id=review.organization_id AND media.channel_id=review.channel_id
    JOIN media_uploads upload ON upload.target_media_id=media.id AND upload.organization_id=media.organization_id AND upload.asset_id=review.asset_id AND upload.version=review.upload_version
    WHERE review.organization_id=? AND review.channel_id=? AND media.archive_asset_id=review.asset_id
    ORDER BY review.reviewed_at DESC LIMIT 100`,
    )
    .bind(auth.principal.organizationId, auth.channel.id)
    .all();
  return Response.json(
    { items: rows.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}
