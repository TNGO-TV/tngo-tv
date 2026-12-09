import {
  GET as officialMedia,
  officialMediaForChannels,
} from "../../app/api/v1/channels/[slug]/official-media/route";
import { getD1 } from "../../db";
import { listPublicFlares } from "./brand-flares";
import {
  getVerifiedBrandChannel,
  type VerifiedFoundingBrandChannel,
} from "./founding-brand-channels";
import {
  brandStillPath,
  brandStillSet,
  exactMediaShape,
  type BrandMediaTile,
} from "../domain/brand-presentation";

type Item = {
  id: string;
  title: string;
  shortForm: boolean;
  showOnChannel: boolean;
  playbackStatus: string;
  channelSlug?: string;
  watchPagePath?: string | null;
  playbackEndpoint?: string | null;
  cardArtworkPath?: string | null;
};
export type BrandStill = {
  id: string;
  channelSlug: string;
  playbackId: string;
  width: number;
  height: number;
  version: string;
  time: number;
  shortForm: boolean;
};

/** Same rights/review/release authority as playback; a poster never widens access. */
async function singleChannelItems(slug: string): Promise<Item[]> {
  const response = await officialMedia(
    new Request(`https://tngo.tv/api/v1/channels/${encodeURIComponent(slug)}/official-media`),
    { params: Promise.resolve({ slug }) },
  );
  if (!response.ok) return [];
  return ((await response.json()) as { items: Item[] }).items;
}

export async function getBrandMedia(
  source: string | readonly VerifiedFoundingBrandChannel[],
): Promise<{ tiles: BrandMediaTile[]; stills: BrandStill[] }> {
  const slugs = typeof source === "string" ? [source] : source.map((channel) => channel.slug);
  if (!slugs.length) return { tiles: [], stills: [] };
  const [items, rows] = await Promise.all([
    typeof source === "string" ? singleChannelItems(source) : officialMediaForChannels(source),
    getD1()
      .prepare(
        `SELECT o.id, mux.playback_id AS playbackId,
    dims.width, dims.height, mux.updated_at AS version, mux.duration_ms AS durationMs
    FROM official_channel_media o
    JOIN channels c ON c.id=o.channel_id AND c.organization_id=o.organization_id
    JOIN media_assets a ON a.id=o.archive_asset_id AND a.organization_id=o.organization_id
    JOIN media_asset_mux_playback mux ON mux.asset_id=a.id AND mux.organization_id=a.organization_id
      AND mux.mux_asset_id=a.provider_asset_id AND mux.status='ready' AND mux.playback_policy='signed'
    JOIN media_asset_video_metadata dims ON dims.asset_id=a.id AND dims.organization_id=a.organization_id
      AND dims.provider_asset_id=a.provider_asset_id
    WHERE c.slug IN (SELECT value FROM json_each(?)) AND c.organization_id='org_tngo' AND a.video_provider='mux'
    ORDER BY o.public_approved_at DESC, o.id DESC`,
      )
      .bind(JSON.stringify(slugs))
      .all<{
        id: string;
        playbackId: string;
        width: number;
        height: number;
        version: string;
        durationMs: number;
      }>(),
  ]);
  const approved = items.filter(
    (item) => item.showOnChannel && item.playbackStatus === "ready" && item.watchPagePath,
  );
  if (!approved.length) return { tiles: [], stills: [] };
  const stills: BrandStill[] = [],
    tiles: BrandMediaTile[] = [];
  const itemsById = new Map(approved.map((item) => [item.id, item]));
  for (const row of rows.results) {
    const item = itemsById.get(row.id);
    if (!item || !exactMediaShape(row.width, row.height, item.shortForm ? "story" : "film"))
      continue;
    const slug = typeof source === "string" ? source : item.channelSlug;
    if (!slug) continue;
    // Deterministic still a quarter of the way in, past black openers and title cards.
    // Never crop or pad.
    const time = Math.round(Math.max(0, (row.durationMs || 4000) / 4000) * 10) / 10;
    const version = `${row.version}-${row.playbackId}-${time}`;
    stills.push({ ...row, channelSlug: slug, time, version, shortForm: item.shortForm });
    // The reviewed card artwork chosen for the film, else the film's own still.
    // The channel banner is only a fallback poster: every film card shows its own frame instead.
    const artwork =
      !item.shortForm &&
      item.cardArtworkPath?.startsWith("/") &&
      !/^\/api\/v1\/brand-artwork\/[^/?]+\/channel_hero(?:\?|$)/.test(item.cardArtworkPath)
        ? item.cardArtworkPath
        : undefined;
    tiles.push({
      id: item.id,
      title: item.title,
      image: artwork ?? brandStillPath(slug, item.id, version),
      srcSet: artwork ? undefined : brandStillSet(slug, item.id, version),
      width: row.width,
      height: row.height,
      href: item.watchPagePath!,
      playbackEndpoint: item.playbackEndpoint ?? undefined,
      captionsEndpoint: `/api/v1/watch/${encodeURIComponent(item.id)}/captions`,
      durationMs: row.durationMs || undefined,
    });
  }
  return { tiles, stills };
}

export async function getBrandLibraryMedia(channel: VerifiedFoundingBrandChannel) {
  const media = await getBrandMedia([channel]);
  const storyIds = new Set(media.stills.filter((item) => item.shortForm).map((item) => item.id));
  const films = media.tiles.filter((item) => !storyIds.has(item.id));
  const stories = media.tiles.filter((item) => storyIds.has(item.id));
  return { films, stories };
}

export async function getBrandPresentation(channel: VerifiedFoundingBrandChannel) {
  const [{ films, stories }, board, selection] = await Promise.all([
    getBrandLibraryMedia(channel),
    listPublicFlares(channel.slug, { all: true }),
    getD1()
      .prepare(
        "SELECT featured_media_id AS id FROM channels WHERE id=? AND organization_id='org_tngo'",
      )
      .bind(channel.id)
      .first<{ id: string | null }>(),
  ]);
  const flares = board.filter((item) => exactMediaShape(item.width, item.height, "flare"));
  const featured = selection?.id ? films.find((item) => item.id === selection.id) : undefined;
  return {
    channel,
    films,
    stories,
    flares,
    banner: featured ?? films[0],
    phoneBanner: stories[0],
    // Only the reviewed published profile can supply About. Legacy editorial summaries are not brand copy.
    about: channel.hero.image.startsWith("/api/v1/brand-artwork/")
      ? channel.description.trim()
      : "",
  };
}

export async function resolveBrandStill(slug: string, itemId?: string | null, portrait = false) {
  const channel = await getVerifiedBrandChannel(slug);
  if (!channel) return null;
  const { stills } = await getBrandMedia([channel]);
  return itemId
    ? (stills.find((item) => item.id === itemId) ?? null)
    : (stills.find((item) => item.shortForm === portrait) ?? null);
}
