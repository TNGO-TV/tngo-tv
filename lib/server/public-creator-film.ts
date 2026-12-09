import { storedSponsorReads } from "../domain/sponsor-reads";
import { getD1 } from "../../db";
import { creatorPublicationMedia } from "./creator-submissions";
import { getPublishedCreatorProfile, getPublishedCreatorProfiles } from "./creator-public-profiles";
import { muxPlaybackConfigured } from "./mux-playback";
import { shortFormEligibleSql } from "./short-form-video";
import {
  creatorRetainedOriginalSql,
  creatorPublicationFingerprintSql,
} from "./creator-media-custody";
type Row = {
  publishedAt: string;
  sponsorReads: string;
  id: string;
  channelSlug: string;
  title: string;
  description: string;
  seriesTitle: string;
  videoFormat: string;
  providerAssetId: string;
  captionStatus: string;
  captionText: string;
  version: number;
  durationMs: number | null;
  videoProvider: string;
  assetId: string;
  videoWidth: number;
  videoHeight: number;
  muxPlaybackId: string | null;
};
const media = creatorPublicationMedia;
const select = `SELECT strftime('%Y-%m-%dT%H:%M:%fZ',publication.published_at) AS publishedAt,revision.sponsor_reads AS sponsorReads,media.id,c.slug AS channelSlug,COALESCE(media.studio_title,revision.title) AS title,COALESCE(media.studio_label,revision.synopsis) AS description,
 asset.video_provider AS videoProvider,asset.id AS assetId,
 (SELECT width FROM media_asset_video_metadata d WHERE d.asset_id=asset.id AND d.organization_id=asset.organization_id AND d.provider_asset_id=asset.provider_asset_id) AS videoWidth,
 (SELECT height FROM media_asset_video_metadata d WHERE d.asset_id=asset.id AND d.organization_id=asset.organization_id AND d.provider_asset_id=asset.provider_asset_id) AS videoHeight,
 (SELECT playback_id FROM media_asset_mux_playback mp WHERE mp.asset_id=asset.id AND mp.status='ready' AND mp.playback_policy='signed') AS muxPlaybackId,
 publication.series_title AS seriesTitle,publication.video_format AS videoFormat,publication.version,
 revision.caption_status AS captionStatus,revision.caption_text AS captionText,asset.provider_asset_id AS providerAssetId,
 (SELECT duration_ms FROM media_asset_video_metadata metadata WHERE metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id AND metadata.provider_asset_id=asset.provider_asset_id) AS durationMs
 ${media.joins}
 JOIN creator_media_publications publication ON publication.media_id=media.id AND publication.organization_id=media.organization_id AND publication.channel_id=media.channel_id
  AND publication.status='published' AND publication.media_release_version=media.release_version
 JOIN verified_studio_video_slots slot ON slot.asset_id=asset.id AND slot.slot=CASE WHEN publication.video_format='short_form' THEN 'story' ELSE 'film' END
 JOIN creator_submission_revisions revision ON revision.submission_id=publication.submission_id AND revision.revision=publication.submission_revision AND revision.content_sha256=publication.content_sha256
 JOIN channels c ON c.id=media.channel_id AND c.organization_id=media.organization_id
  AND c.channel_type='creator' AND c.verification_status='verified' AND c.publishing_status='active'
 JOIN channel_studio_workspaces workspace ON workspace.channel_id=c.id AND workspace.organization_id=c.organization_id AND workspace.status='active'
 WHERE media.organization_id='org_tngo' AND media.media_kind='video' AND media.inclusion_status='included_public'
 AND media.release_status='public_preview' AND media.public_approved_at IS NOT NULL
 AND ${media.rightsSql} AND ${media.playbackSql} AND upload.public_release_confirmed=1
 AND ${creatorRetainedOriginalSql} AND ${creatorPublicationFingerprintSql}=publication.media_fingerprint
 AND (publication.video_format='film' OR ${shortFormEligibleSql("asset")})`;
function project(
  row: Row,
  profile: NonNullable<Awaited<ReturnType<typeof getPublishedCreatorProfile>>>,
) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    publishedAt: row.publishedAt,
    seriesTitle: row.seriesTitle,
    shortForm: row.videoFormat === "short_form",
    width: Number(row.videoWidth),
    height: Number(row.videoHeight),
    channelSlug: profile.slug,
    channelName: profile.name,
    channelPath: profile.channelPath,
    disclosure: profile.disclosure,
    ...(row.videoProvider === "mux" &&
    row.muxPlaybackId &&
    Math.abs(
      Number(row.videoWidth) / Number(row.videoHeight) -
        (row.videoFormat === "short_form" ? 9 / 16 : 16 / 9),
    ) < 0.005
      ? {
          thumbnailPath: `/api/v1/watch/${encodeURIComponent(row.id)}/thumbnail?v=${encodeURIComponent(row.muxPlaybackId)}&f=q`,
        }
      : {}),
    artworkPath: profile.hero.image,
    durationMs: row.durationMs && row.durationMs > 0 ? Number(row.durationMs) : undefined,
    watchPagePath: `/watch/films/${encodeURIComponent(row.id)}`,
    playbackStatus: "ready" as const,
    playbackEndpoint: `/api/v1/creator-films/${encodeURIComponent(row.id)}/playback`,
    captionsEndpoint:
      row.captionStatus === "provided"
        ? `/api/v1/creator-films/${encodeURIComponent(row.id)}/captions`
        : undefined,
    catalogueEndpoint: `/api/v1/creators/${encodeURIComponent(profile.slug)}/films`,
  };
}
async function resolve(id: string) {
  if (!id || id.length > 200 || !muxPlaybackConfigured()) return null;
  const row = await getD1()
    .prepare(select + " AND media.id=? LIMIT 1")
    .bind(id)
    .first<Row>();
  if (!row) return null;
  const profile = await getPublishedCreatorProfile(row.channelSlug);
  return profile ? { row, profile } : null;
}
export async function getPublicCreatorFilm(id: string) {
  const resolved = await resolve(id);
  return resolved ? project(resolved.row, resolved.profile) : null;
}
export async function getPublicCreatorFilms(
  slug: string,
  published?: NonNullable<Awaited<ReturnType<typeof getPublishedCreatorProfile>>>,
) {
  if (!muxPlaybackConfigured()) return [];
  const profile = published ?? (await getPublishedCreatorProfile(slug));
  if (!profile || profile.slug !== slug) return [];
  const rows = await getD1()
    .prepare(
      select + " AND c.slug=? ORDER BY publication.published_at DESC,media.id DESC LIMIT 200",
    )
    .bind(slug)
    .all<Row>();
  return rows.results.map((row) => project(row, profile));
}
/** Read the directory tiles in one statement. The input profiles have already
 * passed publication checks; the media query still enforces rights and release. */
export async function creatorDirectoryFilms(
  profiles: Awaited<ReturnType<typeof getPublishedCreatorProfiles>>,
) {
  if (!profiles.length || !muxPlaybackConfigured()) return [];
  const bySlug = new Map(profiles.map((profile) => [profile.slug, profile]));
  const rows = await getD1()
    .prepare(
      `WITH media_rows AS (${select}
    AND c.slug IN (SELECT value FROM json_each(?))
  ), ranked AS (SELECT *, ROW_NUMBER() OVER (PARTITION BY channelSlug ORDER BY publishedAt DESC,id DESC) AS position FROM media_rows)
    SELECT * FROM ranked WHERE position <= 200 ORDER BY publishedAt DESC,id DESC`,
    )
    .bind(JSON.stringify([...bySlug.keys()]))
    .all<Row>();
  return rows.results.flatMap((row) => {
    const profile = bySlug.get(row.channelSlug);
    return profile ? [project(row, profile)] : [];
  });
}

/** These private values are consumed only by the signed player and caption HTTP handlers. */
export async function getPublicCreatorPlayback(id: string) {
  const resolved = await resolve(id);
  return resolved
    ? {
        providerAssetId: resolved.row.providerAssetId,
        videoProvider: resolved.row.videoProvider,
        assetId: resolved.row.assetId,
        mediaRevision: String(resolved.row.version),
        shortForm: resolved.row.videoFormat === "short_form",
        durationMs: resolved.row.durationMs,
        sponsorReads: storedSponsorReads(resolved.row.sponsorReads),
      }
    : null;
}
export async function getPublicCreatorCaptions(id: string) {
  const resolved = await resolve(id);
  return resolved?.row.captionStatus === "provided" ? resolved.row.captionText : null;
}

/** Same exact release/custody predicate as watch and signed playback; profiles resolve in a batch. */
export async function getPublicCreatorShortFormCandidates(
  channelSlug: string | null,
  cursor: { publishedAt: string; id: string } | null,
) {
  if (!muxPlaybackConfigured()) throw new Error("SHORT_FORM_PLAYBACK_UNAVAILABLE");
  const published = "strftime('%Y-%m-%dT%H:%M:%fZ',publication.published_at)";
  const clauses = ["publication.video_format='short_form'", published + " IS NOT NULL"];
  const values: string[] = [];
  if (channelSlug) {
    clauses.push("c.slug=?");
    values.push(channelSlug);
  }
  if (cursor) {
    clauses.push(`(${published}<? OR (${published}=? AND media.id<?))`);
    values.push(cursor.publishedAt, cursor.publishedAt, cursor.id);
  }
  const rows = (
    await getD1()
      .prepare(
        `${select} AND ${clauses.join(" AND ")} ORDER BY ${published} DESC,media.id DESC LIMIT 49`,
      )
      .bind(...values)
      .all<Row>()
  ).results;
  if (!rows.length) return [];
  const profiles = new Map(
    (await getPublishedCreatorProfiles()).map((profile) => [profile.slug, profile]),
  );
  return rows.map((row) => {
    const profile = profiles.get(row.channelSlug);
    return {
      id: row.id,
      publishedAt: row.publishedAt,
      film: profile ? project(row, profile) : null,
    };
  });
}

/** Bounded cross-creator catalogue with the same publication and rights gates. */
export async function listPublicCreatorWatchFilms(channelSlug: string | null = null) {
  if (!muxPlaybackConfigured()) return [];
  const profiles = new Map(
    (await getPublishedCreatorProfiles()).map((profile) => [profile.slug, profile]),
  );
  const rows = await getD1()
    .prepare(
      select +
        " AND publication.video_format='film'" +
        (channelSlug ? " AND c.slug=?" : "") +
        " ORDER BY publication.published_at DESC,media.id DESC LIMIT 48",
    )
    .bind(...(channelSlug ? [channelSlug] : []))
    .all<Row>();
  return rows.results
    .flatMap((row) => {
      const profile = profiles.get(row.channelSlug);
      return profile ? [project(row, profile)] : [];
    })
    .slice(0, 24);
}
