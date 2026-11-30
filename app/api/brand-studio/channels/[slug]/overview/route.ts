import { getD1 } from "../../../../../../db";
import { requireBrandChannel } from "../../../../../../lib/server/brand-studio";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;
  const db = getD1();
  const scope = [auth.principal.organizationId, auth.channel.id];
  const [profile, media] = await Promise.all([
    getVerifiedBrandChannel(slug),
    db
      .prepare(
        `SELECT id, title, status, rights, updated FROM (SELECT m.id, COALESCE(NULLIF(m.studio_title, ''), m.title) AS title,
        COALESCE((SELECT r.status FROM studio_media_reviews r
          JOIN media_uploads u ON u.organization_id = r.organization_id AND u.channel_id = r.channel_id
            AND u.target_media_id = r.media_id AND u.asset_id = r.asset_id AND u.version = r.upload_version
          WHERE r.organization_id = m.organization_id AND r.channel_id = m.channel_id
            AND r.media_id = m.id AND r.asset_id = m.archive_asset_id),
          CASE WHEN m.public_approved_at IS NOT NULL AND m.inclusion_status = 'included_public'
            AND m.release_status = 'public_preview' THEN 'approved' ELSE 'awaiting_review' END) AS status,
        (SELECT MAX(u.rights_confirmed) FROM media_uploads u WHERE u.organization_id = m.organization_id
          AND u.channel_id = m.channel_id AND u.target_media_id = m.id AND u.asset_id = m.archive_asset_id) AS rights,
        m.updated_at AS updated
      FROM official_channel_media m WHERE m.organization_id = ? AND m.channel_id = ?
        AND m.inclusion_status IN ('included_private', 'included_public')
      UNION ALL
      SELECT f.id, f.body AS title, f.status, NULL AS rights, COALESCE(f.removed_at, f.created_at) AS updated
      FROM brand_flares f WHERE f.organization_id = ? AND f.channel_id = ?
    ) ORDER BY updated DESC, id`,
      )
      .bind(...scope, ...scope)
      .all(),
  ]);
  return Response.json(
    {
      name: auth.channel.name,
      path: profile?.channelPath ?? null,
      description: profile?.description ?? "",
      website: profile?.websiteUrl ?? null,
      media: media.results,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
