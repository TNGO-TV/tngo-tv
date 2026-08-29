import { getD1 } from "../../../../../../db";
import { isPermanentlyExcludedDriveItem } from "../../../../../../lib/domain/drive-intake";
import { apiError } from "../../../../../../lib/server/request";
import { requireStudioOwner } from "../../../../../../lib/server/studio";

type RouteContext = { params: Promise<{ itemId: string }> };

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;

  const { itemId } = await context.params;
  const item = await getD1()
    .prepare(`
      SELECT ocm.source_file_id AS sourceFileId,
             ocm.source_path AS sourcePath,
             ocm.title
      FROM official_channel_media ocm
      JOIN channels c ON c.id = ocm.channel_id
      WHERE ocm.id = ? AND ocm.organization_id = ?
        AND ocm.source_provider = 'google_drive'
        AND ocm.inclusion_status = 'included_private'
        AND ocm.release_status = 'draft_only'
        AND ocm.automatic_publish = 0
        AND ocm.automatic_syndication = 0
        AND c.channel_type = 'manufacturer'
        AND c.verification_status = 'verified'
        AND c.publishing_status = 'active'
      LIMIT 1
    `)
    .bind(itemId, auth.organizationId)
    .first<{ sourceFileId: string; sourcePath: string; title: string }>();

  if (!item) return apiError("MEDIA_NOT_FOUND", "The private source item was not found.", 404);
  if (!/^[A-Za-z0-9_-]{10,120}$/.test(item.sourceFileId)) {
    return apiError("INVALID_SOURCE", "The private source reference is invalid.", 409);
  }
  if (isPermanentlyExcludedDriveItem({
    sourceFileId: item.sourceFileId,
    path: item.sourcePath,
    title: item.title,
  })) {
    return apiError("SOURCE_EXCLUDED", "This source is permanently excluded from intake.", 403);
  }

  return new Response(null, {
    status: 302,
    headers: {
      location: `https://drive.google.com/file/d/${encodeURIComponent(item.sourceFileId)}/view`,
      "cache-control": "private, no-store",
      "referrer-policy": "no-referrer",
    },
  });
}
