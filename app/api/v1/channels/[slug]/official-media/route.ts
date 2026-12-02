import { getBrandCapabilities } from "../../../../../../lib/server/brand-capabilities";
import { shortFormEligibleSql } from "../../../../../../lib/server/short-form-video";
import { isExcludedMarketingVideo } from "../../../../../../lib/domain/original-video-selection";
import { getD1 } from "../../../../../../db";
import { isAllowedFoundingBrandArtwork } from "../../../../../../lib/domain/founding-brand-media-review";
import { getVerifiedBrandChannel } from "../../../../../../lib/server/founding-brand-channels";
import { streamPlaybackConfigured } from "../../../../../../lib/server/cloudflare-stream";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const configured = await getVerifiedBrandChannel(slug);
  if (!configured) return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404 });

  const [capabilities, result] = await Promise.all([
    getBrandCapabilities(configured.id),
    publicMediaRows([slug]),
  ]);
  const items = channelItems(slug, configured, result.results);
  return Response.json(
    {
      channel: {
        name: configured.name,
        disclosure: configured.officialChannelDisclosure,
      },
      capabilities: {
        plan: capabilities.plan,
        featuredLimit: capabilities.featuredLimit,
        productLimit: capabilities.productLimit,
      },
      counts: {
        videos: items.filter((item) => item.mediaKind === "video").length,
        playableVideos: items.filter(
          (item) => item.mediaKind === "video" && item.playbackStatus === "ready",
        ).length,
        pendingVideos: items.filter(
          (item) => item.mediaKind === "video" && item.playbackStatus !== "ready",
        ).length,
        images: items.filter((item) => item.mediaKind === "image").length,
      },
      items,
    },
    { headers: { "cache-control": "no-store" } },
  );
}

type Channel = NonNullable<Awaited<ReturnType<typeof getVerifiedBrandChannel>>>;

async function publicMediaRows(slugs: readonly string[]) {
  return getD1()
    .prepare(
      `
      WITH approved_editorial AS (
        SELECT editorial.*
        FROM official_channel_media_editorial_versions editorial
        JOIN (
          SELECT media_id, MAX(version) AS version
          FROM official_channel_media_editorial_versions
          WHERE status = 'approved'
          GROUP BY media_id
        ) approved
          ON approved.media_id = editorial.media_id AND approved.version = editorial.version
      )
      SELECT c.slug AS channelSlug, ocm.id, ocm.title AS sourceFilename, ocm.source_path AS sourcePath, ma.sha256 AS archiveSha256,
             COALESCE(ocm.studio_title, editorial.curated_title, ocm.title) AS publicTitle,
             COALESCE(ocm.studio_label, editorial.curated_synopsis, ocm.description) AS publicDescription,
             editorial.version AS editorialVersion,
             COALESCE(ocm.studio_title, editorial.curated_title) AS approvedTitle,
             (
               SELECT disclosure.disclosure_text FROM channel_relationship_disclosures disclosure
               WHERE disclosure.channel_id = c.id
                 AND disclosure.organization_id = c.organization_id
                 AND disclosure.disclosure_kind = 'official_channel_authorship'
                 AND disclosure.status = 'active'
               ORDER BY disclosure.version DESC LIMIT 1
             ) AS officialDisclosure,
             ocm.media_kind AS mediaKind, ocm.mime_type AS mimeType,
             ocm.orientation, video_details.show_on_channel AS showOnChannel, video_details.selected_at AS selectedAt, video_details.version AS selectionVersion,
             COALESCE(video_details.category, 'general') AS videoCategory, video_details.video_format AS videoFormat,
             CASE WHEN video_details.video_format='short_form' AND ${shortFormEligibleSql("ma")} THEN 1 ELSE 0 END AS shortForm,
             ocm.collection, ocm.local_preview_path AS localPreviewPath,
             editorial.card_artwork_path AS editorialArtworkPath,
             presentation.card_artwork_path AS presentationArtworkPath,
             COALESCE(editorial.channel_section, presentation.channel_section, ocm.collection) AS channelSection,
             COALESCE(editorial.artwork_disclosure, presentation.artwork_disclosure) AS artworkDisclosure,
             CASE WHEN ocm.management_version>1 THEN ocm.sort_order ELSE COALESCE(editorial.display_order, ocm.sort_order) END AS displayOrder,
             playback.playback_status AS playbackStatus,
             playback.source_kind AS playbackSourceKind,
             ma.filename AS archiveFilename, ma.video_provider AS videoProvider,
             CASE WHEN EXISTS (SELECT 1 FROM verified_studio_video_slots slot WHERE slot.asset_id=ma.id AND slot.slot=CASE WHEN video_details.video_format='short_form' THEN 'story' ELSE 'film' END)
                        AND ma.status = 'ready'
                        AND ma.video_provider = playback.source_kind
                        AND (ma.video_provider = 'cloudflare_stream' OR EXISTS (
                          SELECT 1 FROM media_asset_mux_playback mux
                          WHERE mux.asset_id = ma.id AND mux.status = 'ready' AND mux.playback_policy = 'signed'))
                        AND ma.stream_access_policy = 'signed_required'
                        AND ma.provider_asset_id IS NOT NULL
                        AND ocm.public_approved_at IS NOT NULL
                        AND EXISTS (
                          SELECT 1
                          FROM media_uploads public_upload
                          WHERE public_upload.organization_id = ocm.organization_id
                            AND public_upload.channel_id = ocm.channel_id
                            AND public_upload.target_media_id = ocm.id
                            AND public_upload.asset_id = ocm.archive_asset_id
                            AND public_upload.rights_confirmed = 1
                            AND public_upload.public_release_confirmed = 1
                            AND public_upload.music_rights_status IN ('none', 'owned', 'licensed')
                        )
                  THEN 1 ELSE 0 END AS streamAssetReady
      FROM official_channel_media ocm
      JOIN channels c ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
      LEFT JOIN official_channel_video_details video_details
        ON video_details.media_id = ocm.id AND video_details.organization_id = ocm.organization_id
       AND video_details.channel_id = ocm.channel_id
      LEFT JOIN official_channel_media_presentation presentation
        ON presentation.media_id = ocm.id
      LEFT JOIN approved_editorial editorial
        ON editorial.media_id = ocm.id
      LEFT JOIN official_channel_media_playback playback
        ON playback.media_id = ocm.id
      LEFT JOIN media_assets ma
        ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
      WHERE c.organization_id = 'org_tngo'
        AND ocm.organization_id = 'org_tngo'
        AND c.slug IN (SELECT value FROM json_each(?))
        AND c.channel_type = 'manufacturer'
        AND c.verification_status = 'verified'
        AND c.publishing_status = 'active'
        AND ocm.inclusion_status = 'included_public'
        AND ocm.release_status = 'public_preview'
        AND ocm.automatic_publish = 0
        AND ocm.automatic_syndication = 0
      ORDER BY ocm.media_kind DESC, displayOrder ASC, publicTitle ASC
    `,
    )
    .bind(JSON.stringify(slugs))
    .all<Record<string, unknown>>();
}

function channelItems(slug: string, configured: Channel, rows: Record<string, unknown>[]) {
  // Signed playback is available when Cloudflare Stream or Mux signing is configured.
  const streamPlaybackAvailable = streamPlaybackConfigured();
  const approvedProfileHero =
    configured.hero?.image === `/api/v1/brand-artwork/${encodeURIComponent(slug)}/channel_hero`
      ? configured.hero.image
      : null;
  const items = rows
    .filter(hasConsistentDeclaredMediaType)
    .filter((item) => item.mediaKind !== "video" || !isExcludedMarketingVideo(item))
    .map((item) => {
      const streamReady =
        item.mediaKind === "video" &&
        item.playbackStatus === "stream_ready" &&
        (item.playbackSourceKind === "cloudflare_stream" || item.playbackSourceKind === "mux") &&
        Number(item.streamAssetReady) === 1 &&
        streamPlaybackAvailable;
      const mediaKind = item.mediaKind === "video" ? "video" : "image";
      const editorialArtwork =
        typeof item.editorialArtworkPath === "string" &&
        (isAllowedFoundingBrandArtwork(slug, item.editorialArtworkPath) ||
          item.editorialArtworkPath === approvedProfileHero)
          ? item.editorialArtworkPath
          : null;
      const presentationArtwork = item.presentationArtworkPath;
      const approvedPresentationArtwork =
        typeof presentationArtwork === "string" &&
        isAllowedFoundingBrandArtwork(slug, presentationArtwork)
          ? presentationArtwork
          : null;
      return {
        channelSlug: slug,
        id: String(item.id),
        title:
          Number(item.editorialVersion) > 0
            ? publicText(item.publicTitle, "Official film", 160)
            : publicMediaTitle(item.publicTitle),
        description: publicText(item.publicDescription, "", 4_000),
        mediaKind,
        shortForm:
          streamReady &&
          Number(item.shortForm) === 1 &&
          Number(item.editorialVersion) > 0 &&
          Boolean(
            publicText(item.approvedTitle, "", 160) && publicText(item.officialDisclosure, "", 500),
          ),
        videoCategory: ["instructional", "product", "brand_story"].includes(
          String(item.videoCategory),
        )
          ? String(item.videoCategory)
          : "general",
        selectionVersion: Number(item.selectionVersion) || 0,
        showOnChannel:
          streamReady &&
          Number(item.showOnChannel) === 1 &&
          (item.videoFormat !== "short_form" ||
            (streamReady &&
              Number(item.shortForm) === 1 &&
              Number(item.editorialVersion) > 0 &&
              Boolean(
                publicText(item.approvedTitle, "", 160) &&
                publicText(item.officialDisclosure, "", 500),
              ))),
        selectedAt:
          streamReady && Number(item.showOnChannel) === 1 && typeof item.selectedAt === "string"
            ? item.selectedAt
            : null,
        orientation: publicOrientation(item.orientation),
        collection: publicText(item.collection, "Official media"),
        localPreviewPath: mediaKind === "image" ? safeImageAssetPath(item.localPreviewPath) : null,
        cardArtworkPath: editorialArtwork ?? approvedPresentationArtwork ?? approvedProfileHero,
        channelSection: publicText(item.channelSection, "Official films"),
        artworkDisclosure: publicText(item.artworkDisclosure, "Brand-supplied channel artwork"),
        playbackStatus: streamReady ? "ready" : "preparing",
        playbackKind: streamReady ? "stream_hls" : null,
        playbackEndpoint: streamReady
          ? `/api/v1/official-channel-media/${encodeURIComponent(String(item.id))}/playback`
          : null,
        watchPagePath:
          streamReady &&
          Number(item.editorialVersion) > 0 &&
          publicText(item.approvedTitle, "", 160) &&
          publicText(item.officialDisclosure, "", 500)
            ? `/watch/films/${encodeURIComponent(String(item.id))}`
            : null,
      };
    });

  return items;
}

/** Directory and single-channel reads use the same rights, approval and artwork checks. */
export async function officialMediaForChannels(channels: readonly Channel[]) {
  if (!channels.length) return [];
  const { results } = await publicMediaRows(channels.map((channel) => channel.slug));
  const byChannel = new Map<string, Record<string, unknown>[]>();
  for (const row of results) {
    const slug = String(row.channelSlug);
    const group = byChannel.get(slug);
    if (group) group.push(row);
    else byChannel.set(slug, [row]);
  }
  return channels.flatMap((channel) =>
    channelItems(channel.slug, channel, byChannel.get(channel.slug) ?? []),
  );
}

function publicMediaTitle(value: unknown) {
  const title = publicText(value)
    .replace(/\.(?:mp4|mov|m4v|webm|mkv|avif|jpe?g|png|webp)$/i, "")
    .replace(/(?:^|\s)(?:reel spec|final|draft \d+|v\d+)(?:\s|$)/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return title || "Official film";
}

function publicText(value: unknown, fallback = "", maximum = 500) {
  if (typeof value !== "string") return fallback;
  const normalized = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return normalized.slice(0, maximum) || fallback;
}

function publicOrientation(value: unknown) {
  return new Set(["portrait", "landscape", "square"]).has(String(value))
    ? (String(value) as "portrait" | "landscape" | "square")
    : ("unknown" as const);
}

function safeImageAssetPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (!/^\/[a-zA-Z0-9/_.-]+\.(?:avif|jpe?g|png|webp)$/i.test(value)) return null;
  return value;
}

function hasConsistentDeclaredMediaType(item: Record<string, unknown>) {
  if (
    typeof item.id !== "string" ||
    typeof item.sourceFilename !== "string" ||
    typeof item.mimeType !== "string"
  )
    return false;
  const sourceName =
    typeof item.archiveFilename === "string" ? item.archiveFilename : item.sourceFilename;
  if (item.mediaKind === "video") {
    return item.mimeType.startsWith("video/") && /\.(?:m4v|mkv|mov|mp4|webm)$/i.test(sourceName);
  }
  if (item.mediaKind === "image") {
    return item.mimeType.startsWith("image/") && /\.(?:avif|jpe?g|png|webp)$/i.test(sourceName);
  }
  return false;
}
