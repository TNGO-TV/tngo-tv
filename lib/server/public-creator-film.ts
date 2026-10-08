import { getD1 } from "../../db";
import { creatorPublicationMedia } from "./creator-submissions";
import { getPublishedCreatorProfile, getPublishedCreatorProfiles } from "./creator-public-profiles";
import { streamPlaybackConfigured } from "./cloudflare-stream";
import { shortFormEligibleSql } from "./short-form-video";
import { creatorRetainedOriginalSql, creatorPublicationFingerprintSql } from "./creator-media-custody";
type Row={publishedAt:string;id:string;channelSlug:string;title:string;description:string;seriesTitle:string;videoFormat:string;providerAssetId:string;captionStatus:string;captionText:string;version:number;durationMs:number|null};
const media=creatorPublicationMedia;
const select=`SELECT strftime('%Y-%m-%dT%H:%M:%fZ',publication.published_at) AS publishedAt,media.id,c.slug AS channelSlug,revision.title,revision.synopsis AS description,
 publication.series_title AS seriesTitle,publication.video_format AS videoFormat,publication.version,
 revision.caption_status AS captionStatus,revision.caption_text AS captionText,asset.provider_asset_id AS providerAssetId,
 (SELECT duration_ms FROM media_asset_video_metadata metadata WHERE metadata.asset_id=asset.id AND metadata.organization_id=asset.organization_id AND metadata.provider_asset_id=asset.provider_asset_id) AS durationMs
 ${media.joins}
 JOIN creator_media_publications publication ON publication.media_id=media.id AND publication.organization_id=media.organization_id AND publication.channel_id=media.channel_id
  AND publication.status='published' AND publication.media_release_version=media.release_version
 JOIN creator_submission_revisions revision ON revision.submission_id=publication.submission_id AND revision.revision=publication.submission_revision AND revision.content_sha256=publication.content_sha256
 JOIN channels c ON c.id=media.channel_id AND c.organization_id=media.organization_id
  AND c.channel_type='creator' AND c.verification_status='verified' AND c.publishing_status='active'
 JOIN channel_studio_workspaces workspace ON workspace.channel_id=c.id AND workspace.organization_id=c.organization_id AND workspace.status='active'
 WHERE media.organization_id='org_tngo' AND media.media_kind='video' AND media.inclusion_status='included_public'
 AND media.release_status='public_preview' AND media.public_approved_at IS NOT NULL
 AND ${media.rightsSql} AND ${media.playbackSql} AND upload.public_release_confirmed=1
 AND ${creatorRetainedOriginalSql} AND ${creatorPublicationFingerprintSql}=publication.media_fingerprint
 AND (publication.video_format='film' OR ${shortFormEligibleSql("asset")})`;
function project(row:Row,profile:NonNullable<Awaited<ReturnType<typeof getPublishedCreatorProfile>>>) {
 return {id:row.id,title:row.title,description:row.description,seriesTitle:row.seriesTitle,shortForm:row.videoFormat==="short_form",
  channelSlug:profile.slug,channelName:profile.name,channelPath:profile.channelPath,disclosure:profile.disclosure,
  artworkPath:profile.hero.image,durationMs:row.durationMs&&row.durationMs>0?Number(row.durationMs):undefined,
  watchPagePath:`/watch/films/${encodeURIComponent(row.id)}`,playbackStatus:"ready" as const,
  playbackEndpoint:`/api/v1/creator-films/${encodeURIComponent(row.id)}/playback`,
  captionsEndpoint:row.captionStatus==="provided"?`/api/v1/creator-films/${encodeURIComponent(row.id)}/captions`:undefined,
  catalogueEndpoint:`/api/v1/creators/${encodeURIComponent(profile.slug)}/films`};
}
async function resolve(id:string) {
 if(!id||id.length>200||!streamPlaybackConfigured())return null;
 const row=await getD1().prepare(select+" AND media.id=? LIMIT 1").bind(id).first<Row>();
 if(!row)return null;
 const profile=await getPublishedCreatorProfile(row.channelSlug);
 return profile?{row,profile}:null;
}
export async function getPublicCreatorFilm(id:string) {
 const resolved=await resolve(id);return resolved?project(resolved.row,resolved.profile):null;
}
export async function getPublicCreatorFilms(slug:string) {
 if(!streamPlaybackConfigured())return [];
 const profile=await getPublishedCreatorProfile(slug);if(!profile)return [];
 const rows=await getD1().prepare(select+" AND c.slug=? ORDER BY publication.published_at DESC,media.id DESC LIMIT 200").bind(slug).all<Row>();
 return rows.results.map(row=>project(row,profile));
}
/** These private values are consumed only by the signed player and caption HTTP handlers. */
export async function getPublicCreatorPlayback(id:string) {
 const resolved=await resolve(id);return resolved?{providerAssetId:resolved.row.providerAssetId,mediaRevision:String(resolved.row.version)}:null;
}
export async function getPublicCreatorCaptions(id:string) {
 const resolved=await resolve(id);return resolved?.row.captionStatus==="provided"?resolved.row.captionText:null;
}

/** Same exact release/custody predicate as watch and signed playback; profiles resolve in a batch. */
export async function getPublicCreatorShortFormCandidates(
 channelSlug: string | null, cursor: {publishedAt: string; id: string} | null,
) {
 if (!streamPlaybackConfigured()) throw new Error("SHORT_FORM_PLAYBACK_UNAVAILABLE");
 const published = "strftime('%Y-%m-%dT%H:%M:%fZ',publication.published_at)";
 const clauses = ["publication.video_format='short_form'", published + " IS NOT NULL"];
 const values: string[] = [];
 if (channelSlug) { clauses.push("c.slug=?"); values.push(channelSlug); }
 if (cursor) {
  clauses.push(`(${published}<? OR (${published}=? AND media.id<?))`);
  values.push(cursor.publishedAt, cursor.publishedAt, cursor.id);
 }
 const rows = (await getD1().prepare(`${select} AND ${clauses.join(" AND ")} ORDER BY ${published} DESC,media.id DESC LIMIT 49`)
  .bind(...values).all<Row>()).results;
 if (!rows.length) return [];
 const profiles = new Map((await getPublishedCreatorProfiles()).map(profile => [profile.slug, profile]));
 return rows.map(row => {
  const profile = profiles.get(row.channelSlug);
  return {id: row.id, publishedAt: row.publishedAt, film: profile ? project(row, profile) : null};
 });
}
