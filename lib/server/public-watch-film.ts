import { getPublicCreatorFilm } from "./public-creator-film";
import { shortFormEligibleSql } from "./short-form-video";
import { getD1 } from "../../db";
import { isExcludedMarketingVideo } from "../domain/original-video-selection";
import { isAllowedFoundingBrandArtwork } from "../domain/founding-brand-media-review";
import { muxPlaybackConfigured } from "./mux-playback";
import {
  getVerifiedBrandChannel,
  getVerifiedFoundingBrandChannels,
} from "./founding-brand-channels";

export type PublicWatchFilm = {
  id: string;
  title: string;
  description: string;
  channelSlug: string;
  channelName: string;
  disclosure: string;
  artworkPath: string | null;
  thumbnailPath?: string;
  durationMs?: number;
  shortForm: boolean;
  channelPath?: string;
  playbackEndpoint?: string;
  captionsEndpoint?: string;
  catalogueEndpoint?: string;
};

const publicFilmSelect = `
    SELECT DISTINCT ocm.id, ocm.public_approved_at AS publishedAt, CASE WHEN video_details.video_format='short_form' AND ${shortFormEligibleSql("ma")} THEN 1 ELSE 0 END AS shortForm, ocm.title AS sourceFilename, ocm.source_path AS sourcePath,
           ocm.mime_type AS mimeType, ocm.duration_ms AS durationMs,
           (SELECT duration_ms FROM media_asset_video_metadata verified_video WHERE verified_video.asset_id=ma.id AND verified_video.organization_id=ma.organization_id AND verified_video.provider_asset_id=ma.provider_asset_id) AS trustedDurationMs,
           ma.id AS assetId, ma.video_provider AS videoProvider,
           (SELECT width FROM media_asset_video_metadata d WHERE d.asset_id=ma.id AND d.organization_id=ma.organization_id AND d.provider_asset_id=ma.provider_asset_id) AS videoWidth,
           (SELECT height FROM media_asset_video_metadata d WHERE d.asset_id=ma.id AND d.organization_id=ma.organization_id AND d.provider_asset_id=ma.provider_asset_id) AS videoHeight,
           (SELECT playback_id FROM media_asset_mux_playback mp WHERE mp.asset_id=ma.id AND mp.status='ready' AND mp.playback_policy='signed') AS muxPlaybackId,
           ma.filename AS archiveFilename, ma.sha256 AS archiveSha256,
           c.slug AS channelSlug, c.name AS channelName,
           COALESCE(ocm.studio_title, editorial.curated_title) AS title, COALESCE(ocm.studio_label, editorial.curated_synopsis) AS description,
           editorial.card_artwork_path AS artworkPath,
           disclosure.disclosure_text AS disclosure
    FROM official_channel_media ocm
    LEFT JOIN official_channel_video_details video_details ON video_details.media_id=ocm.id AND video_details.organization_id=ocm.organization_id AND video_details.channel_id=ocm.channel_id
    JOIN channels c
      ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
     AND c.channel_type = 'manufacturer'
     AND c.verification_status = 'verified' AND c.publishing_status = 'active'
    JOIN channel_relationship_disclosures disclosure
      ON disclosure.channel_id = c.id
     AND disclosure.organization_id = c.organization_id
     AND disclosure.disclosure_kind = 'official_channel_authorship'
     AND disclosure.status = 'active'
     AND disclosure.version = (
       SELECT MAX(current.version) FROM channel_relationship_disclosures current
       WHERE current.channel_id = c.id
         AND current.organization_id = c.organization_id
         AND current.disclosure_kind = 'official_channel_authorship'
         AND current.status = 'active'
     )
    JOIN official_channel_media_editorial_versions editorial
      ON editorial.media_id = ocm.id AND editorial.status = 'approved'
     AND editorial.version = (
       SELECT MAX(approved.version) FROM official_channel_media_editorial_versions approved
       WHERE approved.media_id = ocm.id AND approved.status = 'approved'
     )
    JOIN official_channel_media_playback playback
      ON playback.media_id = ocm.id AND playback.playback_status = 'stream_ready'
     AND playback.source_kind = 'mux'
    JOIN media_assets ma
      ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
     AND ma.status = 'ready' AND ma.video_provider = playback.source_kind
     AND ma.stream_access_policy = 'signed_required' AND ma.provider_asset_id IS NOT NULL
    JOIN media_uploads upload
      ON upload.organization_id = ocm.organization_id AND upload.channel_id = ocm.channel_id
     AND upload.target_media_id = ocm.id AND upload.asset_id = ocm.archive_asset_id
     AND upload.rights_confirmed = 1 AND upload.public_release_confirmed = 1
     AND upload.music_rights_status IN ('none', 'owned', 'licensed')
    WHERE EXISTS (SELECT 1 FROM verified_studio_video_slots slot WHERE slot.asset_id=ma.id AND slot.slot=CASE WHEN video_details.video_format='short_form' THEN 'story' ELSE 'film' END)
      AND ocm.organization_id = 'org_tngo'
      AND ocm.media_kind = 'video' AND ocm.inclusion_status = 'included_public'
      AND ocm.release_status = 'public_preview' AND ocm.public_approved_at IS NOT NULL
      AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
  `;

/** Public page metadata only. Playback credentials remain in the playback endpoint. */
export async function getPublicWatchFilm(itemId: string): Promise<PublicWatchFilm | null> {
  if (!itemId || itemId.length > 200 || !muxPlaybackConfigured()) return null;
  const row = await getD1()
    .prepare(`${publicFilmSelect} AND ocm.id=? LIMIT 1`)
    .bind(itemId)
    .first<Record<string, unknown>>();
  return row ? projectPublicWatchFilm(row, getVerifiedBrandChannel) : getPublicCreatorFilm(itemId);
}

async function projectPublicWatchFilm(
  row: Record<string, unknown> | null,
  resolveChannel: typeof getVerifiedBrandChannel,
): Promise<PublicWatchFilm | null> {
  if (!row || isExcludedMarketingVideo(row)) return null;
  const filename =
    typeof row.archiveFilename === "string" ? row.archiveFilename : row.sourceFilename;
  if (
    typeof row.mimeType !== "string" ||
    !row.mimeType.startsWith("video/") ||
    typeof filename !== "string" ||
    !/\.(?:m4v|mkv|mov|mp4|webm)$/i.test(filename)
  )
    return null;
  const title = publicText(row.title, 160);
  const disclosure = publicText(row.disclosure, 500);
  if (!title || !disclosure) return null;
  const channelSlug = String(row.channelSlug);
  const channel = await resolveChannel(channelSlug);
  if (!channel) return null;
  const approvedProfileHero =
    channel.hero?.image === `/api/v1/brand-artwork/${encodeURIComponent(channelSlug)}/channel_hero`
      ? channel.hero.image
      : null;
  const durationMs = Number(Number(row.shortForm) === 1 ? row.trustedDurationMs : row.durationMs);
  return {
    captionsEndpoint: `/api/v1/watch/${encodeURIComponent(String(row.id))}/captions`,
    id: String(row.id),
    shortForm: Number(row.shortForm) === 1,
    title,
    description: publicText(row.description, 4_000),
    ...(typeof row.publishedAt === "string" ? { publishedAt: row.publishedAt } : {}),
    channelSlug,
    channelName: publicText(channel.name, 160),
    disclosure: channel.officialChannelDisclosure,
    artworkPath:
      typeof row.artworkPath === "string" &&
      (isAllowedFoundingBrandArtwork(channelSlug, row.artworkPath) ||
        row.artworkPath === approvedProfileHero)
        ? row.artworkPath
        : approvedProfileHero,
    ...(row.videoProvider === "mux" &&
    row.muxPlaybackId &&
    Math.abs(
      Number(row.videoWidth) / Number(row.videoHeight) -
        (Number(row.shortForm) === 1 ? 9 / 16 : 16 / 9),
    ) < 0.005
      ? {
          thumbnailPath: `/api/v1/watch/${encodeURIComponent(String(row.id))}/thumbnail?v=${encodeURIComponent(String(row.muxPlaybackId))}&f=q`,
        }
      : {}),
    ...(Number.isSafeInteger(durationMs) && durationMs > 0 ? { durationMs } : {}),
  };
}

function publicText(value: unknown, maximum: number) {
  return typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, maximum)
    : "";
}

export type ShortFormCursor = { publishedAt: string; id: string };
export async function getPublicShortFormPage(
  channelSlug: string | null,
  cursor: ShortFormCursor | null,
) {
  if (!muxPlaybackConfigured()) throw new Error("SHORT_FORM_PLAYBACK_UNAVAILABLE");
  const clauses = ["video_details.video_format='short_form'", shortFormEligibleSql("ma")];
  const values: string[] = [];
  if (channelSlug) {
    clauses.push("c.slug=?");
    values.push(channelSlug);
  }
  if (cursor) {
    clauses.push("(ocm.public_approved_at<? OR (ocm.public_approved_at=? AND ocm.id<?))");
    values.push(cursor.publishedAt, cursor.publishedAt, cursor.id);
  }
  const rows = (
    await getD1()
      .prepare(
        `${publicFilmSelect} AND ${clauses.join(" AND ")} ORDER BY ocm.public_approved_at DESC,ocm.id DESC LIMIT 49`,
      )
      .bind(...values)
      .all<Record<string, unknown>>()
  ).results;
  if (!rows.length) return { items: [], next: null };
  // Resolve the approved brand catalogue in a bounded number of queries, not once per film.
  const channels = new Map(
    (await getVerifiedFoundingBrandChannels()).map((channel) => [channel.slug, channel]),
  );
  const resolveChannel = async (slug: string) => channels.get(slug) ?? null;
  const items: PublicWatchFilm[] = [];
  let scanned = 0;
  // A bounded scan prevents unpublished profiles or excluded sources from causing unbounded work.
  for (const row of rows.slice(0, 48)) {
    const film = await projectPublicWatchFilm(row, resolveChannel);
    scanned++;
    if (film?.shortForm) items.push(film);
    if (items.length === 24) break;
  }
  const last = rows[scanned - 1];
  const next =
    last && scanned < rows.length
      ? { publishedAt: String(last.publishedAt), id: String(last.id) }
      : null;
  return { items, next };
}

/** Internal bounded candidates for the shared Flares feed. Null films keep scan cursors honest. */
export async function getPublicBrandShortFormCandidates(
  channelSlug: string | null,
  cursor: ShortFormCursor | null,
) {
  if (!muxPlaybackConfigured()) throw new Error("SHORT_FORM_PLAYBACK_UNAVAILABLE");
  const published = "strftime('%Y-%m-%dT%H:%M:%fZ',ocm.public_approved_at)";
  const clauses = [
    "video_details.video_format='short_form'",
    shortFormEligibleSql("ma"),
    published + " IS NOT NULL",
  ];
  const values: string[] = [];
  if (channelSlug) {
    clauses.push("c.slug=?");
    values.push(channelSlug);
  }
  if (cursor) {
    clauses.push(`(${published}<? OR (${published}=? AND ocm.id<?))`);
    values.push(cursor.publishedAt, cursor.publishedAt, cursor.id);
  }
  const query = publicFilmSelect.replace(
    "ocm.public_approved_at AS publishedAt",
    published + " AS publishedAt",
  );
  const rows = (
    await getD1()
      .prepare(
        `${query} AND ${clauses.join(" AND ")} ORDER BY ${published} DESC,ocm.id DESC LIMIT 49`,
      )
      .bind(...values)
      .all<Record<string, unknown>>()
  ).results;
  if (!rows.length) return [];
  const channels = new Map(
    (await getVerifiedFoundingBrandChannels()).map((channel) => [channel.slug, channel]),
  );
  return Promise.all(
    rows.map(async (row) => ({
      id: String(row.id),
      publishedAt: String(row.publishedAt),
      film: await projectPublicWatchFilm(row, async (slug) => channels.get(slug) ?? null),
    })),
  );
}

const LONG_FORM_LIMIT = 24;

/**
 * Published long-form (16:9 / landscape) films for the Watch Films row. Same publication, rights,
 * signed-playback and approval gates as the single-film lookup; short-form (9:16) films are
 * excluded and so is any film whose trusted dimensions are portrait.
 */
export async function listPublicWatchFilms(
  options: { channelSlug?: string | null; limit?: number } = {},
): Promise<PublicWatchFilm[]> {
  if (!muxPlaybackConfigured()) return [];
  const limit = Math.max(
    1,
    Math.min(LONG_FORM_LIMIT, Math.floor(options.limit ?? LONG_FORM_LIMIT)),
  );
  const clauses = ["COALESCE(video_details.video_format,'standard') <> 'short_form'"];
  const values: string[] = [];
  const channelSlug = typeof options.channelSlug === "string" ? options.channelSlug.trim() : "";
  if (channelSlug) {
    if (channelSlug.length > 120) return [];
    clauses.push("c.slug=?");
    values.push(channelSlug);
  }
  const rows = (
    await getD1()
      .prepare(
        `${publicFilmSelect} AND ${clauses.join(" AND ")} ORDER BY ocm.public_approved_at DESC,ocm.id DESC LIMIT ${limit * 2}`,
      )
      .bind(...values)
      .all<Record<string, unknown>>()
  ).results;
  if (!rows.length) return [];
  const channels = new Map(
    (await getVerifiedFoundingBrandChannels()).map((channel) => [channel.slug, channel]),
  );
  const films: PublicWatchFilm[] = [];
  for (const row of rows) {
    const film = await projectPublicWatchFilm(row, async (slug) => channels.get(slug) ?? null);
    if (film && !film.shortForm) films.push(film);
    if (films.length === limit) break;
  }
  return films;
}

/**
 * Studio Overview only: the brand films and Stories that the public site can play right now.
 * Same SQL gates and projection as the Watch row and Stories feed, with no page limit.
 */
export async function listPlayableBrandTitleIds(): Promise<{ films: string[]; stories: string[] }> {
  if (!muxPlaybackConfigured()) return { films: [], stories: [] };
  const rows = (
    await getD1()
      .prepare(`${publicFilmSelect} ORDER BY ocm.public_approved_at DESC,ocm.id DESC`)
      .bind()
      .all<Record<string, unknown>>()
  ).results;
  if (!rows.length) return { films: [], stories: [] };
  const channels = new Map(
    (await getVerifiedFoundingBrandChannels()).map((channel) => [channel.slug, channel]),
  );
  const films: string[] = [];
  const stories: string[] = [];
  for (const row of rows) {
    const title = await projectPublicWatchFilm(row, async (slug) => channels.get(slug) ?? null);
    if (title) (title.shortForm ? stories : films).push(title.id);
  }
  return { films, stories };
}
