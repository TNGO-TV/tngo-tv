import { getD1 } from "../../db";
import { creatorPublicationMedia } from "./creator-submissions";
import { creatorRetainedOriginalSql } from "./creator-media-custody";
import { getPublishedBusinessProfile } from "./business-public-profiles";
import { streamPlaybackConfigured } from "./cloudflare-stream";
import { exactMediaShape, type BrandMediaTile } from "../domain/brand-presentation";
type Row = {
  studio_title?: string | null;
  studio_label?: string | null;
  id: string;
  title: string;
  label: string;
  slug: string;
  assetId: string;
  provider: string;
  providerId: string;
  width: number;
  height: number;
  durationMs: number;
  releaseVersion: number;
};
const select = `SELECT media.*,media.description AS label,c.slug,asset.id AS assetId,asset.video_provider AS provider,asset.provider_asset_id AS providerId,
  metadata.width,metadata.height,metadata.duration_ms AS durationMs,media.release_version AS releaseVersion
  ${creatorPublicationMedia.joins} JOIN channels c ON c.id=media.channel_id AND c.organization_id=media.organization_id
  JOIN media_asset_video_metadata metadata ON metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id AND metadata.provider_asset_id=asset.provider_asset_id
  JOIN channel_studio_workspaces workspace ON workspace.channel_id=c.id AND workspace.organization_id=c.organization_id AND workspace.status='active'
  WHERE media.organization_id='org_tngo' AND c.channel_type='business' AND c.verification_status='verified' AND c.publishing_status='active'
  AND media.media_kind='video' AND media.inclusion_status='included_public' AND media.release_status='public_preview' AND media.public_approved_at IS NOT NULL
  AND ${creatorPublicationMedia.rightsSql} AND ${creatorPublicationMedia.playbackSql} AND ${creatorRetainedOriginalSql} AND upload.public_release_confirmed=1`;
function valid(row: Row) {
  return (
    exactMediaShape(row.width, row.height, "film") ||
    (exactMediaShape(row.width, row.height, "story") &&
      row.durationMs > 0 &&
      row.durationMs <= 180000)
  );
}
export const businessFilmVersion = (row: Row) => `${row.releaseVersion}:${row.providerId}`;
export async function getBusinessChannelFilms(
  slug: string,
): Promise<{ films: BrandMediaTile[]; stories: BrandMediaTile[] }> {
  const result: { films: BrandMediaTile[]; stories: BrandMediaTile[] } = { films: [], stories: [] };
  if (!streamPlaybackConfigured() || !(await getPublishedBusinessProfile(slug))) return result;
  const rows = await getD1()
    .prepare(select + " AND c.slug=? ORDER BY media.sort_order,media.id LIMIT 200")
    .bind(slug)
    .all<Row>();
  for (const row of rows.results) {
    if (!valid(row)) continue;
    const tile = {
      id: row.id,
      title: row.studio_title ?? row.title,
      label: row.studio_label ?? row.label,
      image: `/api/v1/business-films/${encodeURIComponent(row.id)}/thumbnail?v=${encodeURIComponent(businessFilmVersion(row))}`,
      href: `/businesses/${encodeURIComponent(slug)}#${slug}-films`,
      width: row.width,
      height: row.height,
      playbackEndpoint: `/api/v1/business-films/${encodeURIComponent(row.id)}/playback`,
      captionsEndpoint: `/api/v1/business-films/${encodeURIComponent(row.id)}/captions`,
    };
    (row.width < row.height ? result.stories : result.films).push(tile);
  }
  return result;
}
export async function getPublicBusinessPlayback(id: string) {
  if (!streamPlaybackConfigured() || id.length > 200) return null;
  const row = await getD1()
    .prepare(select + " AND media.id=? LIMIT 1")
    .bind(id)
    .first<Row>();
  if (!row || !valid(row) || !(await getPublishedBusinessProfile(row.slug))) return null;
  return { ...row, version: businessFilmVersion(row) };
}
