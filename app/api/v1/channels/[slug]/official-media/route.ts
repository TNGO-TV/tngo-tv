import { getD1 } from "../../../../../../db";
import { launchManufacturerChannels } from "../../../../../../lib/domain/manufacturer-channels";
import { streamPlaybackConfigured } from "../../../../../../lib/server/cloudflare-stream";

type RouteContext = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const { slug } = await context.params;
  const configured = launchManufacturerChannels.find((channel) => channel.slug === slug);
  if (!configured) return Response.json({ error: "CHANNEL_NOT_FOUND" }, { status: 404 });

  const result = await getD1()
    .prepare(`
      SELECT ocm.id, ocm.title, ocm.description,
             ocm.media_kind AS mediaKind, ocm.mime_type AS mimeType,
             ocm.byte_size AS byteSize, ocm.width, ocm.height,
             ocm.rotation_degrees AS rotationDegrees,
             ocm.orientation, ocm.duration_ms AS durationMs,
             ocm.collection, ocm.local_preview_path AS localPreviewPath,
             presentation.card_artwork_path AS cardArtworkPath,
             COALESCE(presentation.channel_section, ocm.collection) AS channelSection,
             presentation.artwork_disclosure AS artworkDisclosure,
             playback.playback_status AS playbackStatus,
             playback.preview_path AS previewPlaybackPath,
             playback.source_kind AS playbackSourceKind,
             CASE WHEN ma.status = 'ready'
                        AND ma.video_provider = 'cloudflare_stream'
                        AND ma.provider_asset_id IS NOT NULL
                  THEN 1 ELSE 0 END AS streamAssetReady,
             ocm.release_status AS releaseStatus,
             ocm.automatic_publish AS automaticPublish,
             ocm.automatic_syndication AS automaticSyndication,
             ocm.sort_order AS sortOrder
      FROM official_channel_media ocm
      JOIN channels c ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
      LEFT JOIN official_channel_media_presentation presentation
        ON presentation.media_id = ocm.id
      LEFT JOIN official_channel_media_playback playback
        ON playback.media_id = ocm.id
      LEFT JOIN media_assets ma
        ON ma.id = ocm.archive_asset_id AND ma.organization_id = ocm.organization_id
      WHERE c.organization_id = 'org_tngo'
        AND ocm.organization_id = 'org_tngo'
        AND c.slug = ?
        AND c.channel_type = 'manufacturer'
        AND c.verification_status = 'verified'
        AND c.publishing_status = 'active'
        AND ocm.inclusion_status = 'included_private'
        AND ocm.release_status = 'draft_only'
        AND ocm.automatic_publish = 0
        AND ocm.automatic_syndication = 0
      ORDER BY ocm.media_kind DESC, ocm.sort_order ASC, ocm.title ASC
    `)
    .bind(slug)
    .all<Record<string, unknown>>();

  const provenance = await getD1()
    .prepare(`
      SELECT COUNT(*) AS sourceRecords,
             SUM(CASE WHEN ocm.media_kind = 'video' THEN 1 ELSE 0 END) AS videoSourceRecords,
             SUM(CASE WHEN ocm.inclusion_status = 'source_alias_private' THEN 1 ELSE 0 END) AS aliases
      FROM official_channel_media ocm
      JOIN channels c ON c.id = ocm.channel_id AND c.organization_id = ocm.organization_id
      WHERE c.organization_id = 'org_tngo' AND c.slug = ?
        AND ocm.organization_id = 'org_tngo'
        AND ocm.inclusion_status IN ('included_private', 'source_alias_private')
        AND ocm.automatic_publish = 0 AND ocm.automatic_syndication = 0
    `)
    .bind(slug)
    .first<{ sourceRecords: number | null; videoSourceRecords: number | null; aliases: number | null }>();

  const streamPlaybackAvailable = streamPlaybackConfigured();
  const items = result.results.filter(hasConsistentDeclaredMediaType).map((item) => {
    const previewPlaybackPath = safePrivatePreviewPath(item.previewPlaybackPath);
    const staticReady =
      item.mediaKind === "video" &&
      item.playbackStatus === "private_preview_ready" &&
      item.playbackSourceKind === "owner_only_site_asset" &&
      Boolean(previewPlaybackPath);
    const streamReady =
      item.mediaKind === "video" &&
      item.playbackStatus === "private_preview_ready" &&
      item.playbackSourceKind === "cloudflare_stream" &&
      Number(item.streamAssetReady) === 1 &&
      streamPlaybackAvailable;
    const playbackReady = staticReady || streamReady;
    return {
      ...item,
      playbackSourceKind: undefined,
      streamAssetReady: undefined,
      mediaKind: item.mediaKind,
      localPreviewPath: item.mediaKind === "image" ? safeImageAssetPath(item.localPreviewPath) : null,
      cardArtworkPath: safeImageAssetPath(item.cardArtworkPath),
      automaticPublish: Boolean(item.automaticPublish),
      automaticSyndication: Boolean(item.automaticSyndication),
      playbackStatus: playbackReady ? "private_preview_ready" : "awaiting_private_archive",
      playbackKind: streamReady ? "stream_hls" : staticReady ? "static_mp4" : null,
      playbackEndpoint: streamReady ? `/api/v1/official-channel-media/${encodeURIComponent(String(item.id))}/playback` : null,
      previewPlaybackPath: staticReady ? previewPlaybackPath : null,
    };
  });

  return Response.json(
    {
      channel: {
        name: configured.name,
        disclosure: configured.officialChannelDisclosure,
      },
      counts: {
        videos: items.filter((item) => item.mediaKind === "video").length,
        playableVideos: items.filter((item) => item.mediaKind === "video" && item.playbackStatus === "private_preview_ready").length,
        pendingVideos: items.filter((item) => item.mediaKind === "video" && item.playbackStatus !== "private_preview_ready").length,
        images: items.filter((item) => item.mediaKind === "image").length,
        rejectedTypeMismatches: result.results.length - items.length,
        sourceRecords: Number(provenance?.sourceRecords ?? items.length),
        videoSourceRecords: Number(provenance?.videoSourceRecords ?? 0),
        aliases: Number(provenance?.aliases ?? 0),
      },
      items,
    },
    { headers: { "cache-control": "private, no-store" } },
  );
}

function safePrivatePreviewPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (!/^\/[a-zA-Z0-9/_-]+\.(?:mp4|webm)$/.test(value)) return null;
  return value;
}

function safeImageAssetPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return null;
  if (!/^\/[a-zA-Z0-9/_.-]+\.(?:avif|jpe?g|png|webp)$/i.test(value)) return null;
  return value;
}

function hasConsistentDeclaredMediaType(item: Record<string, unknown>) {
  if (typeof item.title !== "string" || typeof item.mimeType !== "string") return false;
  if (item.mediaKind === "video") {
    return item.mimeType.startsWith("video/") && /\.(?:m4v|mkv|mov|mp4|webm)$/i.test(item.title);
  }
  if (item.mediaKind === "image") {
    return item.mimeType.startsWith("image/") && /\.(?:avif|jpe?g|png|webp)$/i.test(item.title);
  }
  return false;
}
