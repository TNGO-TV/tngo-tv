import { getD1 } from "../../../../../../db";
import { cursorPage, readPageCursor } from "../../../../../../lib/domain/page-cursor";
import {
  BrandStudioInputError,
  brandStudioError,
  requireBrandChannel,
} from "../../../../../../lib/server/brand-studio";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";

const DEFAULT_OVERVIEW_LIMIT = 50;
const MAX_OVERVIEW_LIMIT = 100;

type OverviewItemRow = {
  id: string;
  title: string;
  status: string;
  rights: number | null;
  updated: string;
};

type OverviewTotalsRow = {
  total: number;
  publishedFlares: number;
  clearedMedia: number;
  otherItems: number;
};

const overviewItemsUnion = `
  SELECT m.id, COALESCE(NULLIF(m.studio_title, ''), m.title) AS title,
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
`;

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const auth = await requireBrandChannel(request, slug);
  if (auth.response) return auth.response;

  const url = new URL(request.url);
  const rawLimit = url.searchParams.get("limit");
  let limit = DEFAULT_OVERVIEW_LIMIT;
  if (rawLimit !== null) {
    if (!/^\d+$/.test(rawLimit) || Number(rawLimit) < 1) {
      return Response.json(
        { error: "INVALID_LIMIT", message: "Refresh the channel overview." },
        { status: 400, headers: { "cache-control": "private, no-store" } },
      );
    }
    limit = Math.min(MAX_OVERVIEW_LIMIT, Number(rawLimit));
  }

  const scopeKey = `overview:${auth.principal.organizationId}:${auth.channel.id}`;
  let after: [string, string] | null = null;
  try {
    after = readPageCursor(url.searchParams.get("cursor"), scopeKey, () => {
      throw new BrandStudioInputError("INVALID_CURSOR", "Refresh the channel overview.", 400);
    });
  } catch (error) {
    return brandStudioError(error);
  }

  const db = getD1();
  const scope = [auth.principal.organizationId, auth.channel.id];
  const [profile, media, totals] = await Promise.all([
    getVerifiedBrandChannel(slug),
    db
      .prepare(
        `SELECT id, title, status, rights, updated FROM (${overviewItemsUnion})
         WHERE (? IS NULL OR updated < ? OR (updated = ? AND id < ?))
         ORDER BY updated DESC, id DESC
         LIMIT ?`,
      )
      .bind(
        ...scope,
        ...scope,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[1] ?? null,
        limit + 1,
      )
      .all<OverviewItemRow>(),
    db
      .prepare(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN status = 'live' THEN 1 ELSE 0 END), 0) AS publishedFlares,
           COALESCE(SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END), 0) AS clearedMedia,
           COALESCE(SUM(CASE WHEN status NOT IN ('live', 'approved') THEN 1 ELSE 0 END), 0) AS otherItems
         FROM (${overviewItemsUnion})`,
      )
      .bind(...scope, ...scope)
      .first<OverviewTotalsRow>(),
  ]);

  const page = cursorPage(media.results, limit, scopeKey, (row) => [row.updated, row.id]);
  const summary = {
    total: Number(totals?.total ?? page.length),
    publishedFlares: Number(totals?.publishedFlares ?? 0),
    clearedMedia: Number(totals?.clearedMedia ?? 0),
    otherItems: Number(totals?.otherItems ?? 0),
  };

  return Response.json(
    {
      name: auth.channel.name,
      path: profile?.channelPath ?? null,
      description: profile?.description ?? "",
      website: profile?.websiteUrl ?? null,
      media: page,
      nextCursor: page.nextCursor,
      hasMore: Boolean(page.nextCursor),
      totals: summary,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}
