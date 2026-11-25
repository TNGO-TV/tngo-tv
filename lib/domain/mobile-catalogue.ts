/** Public mobile rows. Only already-public films, stories and 4:5 photos are included. */

export type PublicMediaItem = {
  id: string;
  title: string;
  description: string;
  mediaKind: string;
  orientation: string;
  shortForm?: boolean;
  playbackStatus: string;
  playbackKind?: string | null;
  cardArtworkPath?: string | null;
  localPreviewPath?: string | null;
  watchPagePath?: string | null;
  width?: number;
  height?: number;
  aspectRatio?: string;
};

export type MobileFilm = {
  id: string;
  title: string;
  description: string;
  row: "films" | "stories";
  orientation: "landscape" | "portrait";
  playbackPath: string;
  artworkPath: string | null;
  watchPath: string | null;
};

export type MobileFlare = {
  id: string;
  title: string;
  description: string;
  row: "flares";
  imagePath: string;
  frame: "4:5";
};

const SAFE_ID = /^[A-Za-z0-9_-]{1,80}$/;

export function mobileBrandRows(items: readonly PublicMediaItem[]) {
  const films: MobileFilm[] = [];
  const stories: MobileFilm[] = [];
  const flares: MobileFlare[] = [];
  for (const item of items) {
    if (!SAFE_ID.test(item.id)) continue;
    if (isPlayableVideo(item) && item.orientation === "landscape" && item.shortForm !== true) {
      films.push(film(item, "films", "landscape"));
    } else if (isPlayableVideo(item) && item.orientation === "portrait" && item.shortForm === true) {
      stories.push(film(item, "stories", "portrait"));
    } else if (item.mediaKind === "image" && isFourByFive(item)) {
      const imagePath = publicPath(item.localPreviewPath);
      if (imagePath) {
        flares.push({
          id: item.id,
          title: clip(item.title, "Photo", 160),
          description: clip(item.description, "", 500),
          row: "flares",
          imagePath,
          frame: "4:5",
        });
      }
    }
  }
  return { films, stories, flares };
}

function isPlayableVideo(item: PublicMediaItem) {
  return item.mediaKind === "video" && item.playbackStatus === "ready" && item.playbackKind === "stream_hls";
}

function film(item: PublicMediaItem, row: "films" | "stories", orientation: "landscape" | "portrait"): MobileFilm {
  return {
    id: item.id,
    title: clip(item.title, "Film", 160),
    description: clip(item.description, "", 500),
    row,
    orientation,
    playbackPath: `/api/mobile/v1/films/${item.id}/playback`,
    artworkPath: publicPath(item.cardArtworkPath),
    watchPath: item.watchPagePath === `/watch/films/${item.id}` ? item.watchPagePath : null,
  };
}

export type PublishedFlare = {
  id: string;
  body: string;
  alt: string;
  imagePath: string;
  width: number;
  height: number;
};

/** The brand message board. Only real 4:5 photos become Flares. */
export function mobilePublishedFlares(items: readonly PublishedFlare[]) {
  const flares: MobileFlare[] = [];
  for (const item of items) {
    if (!SAFE_ID.test(item.id) || !isFourByFive(item)) continue;
    const imagePath = publicPath(item.imagePath);
    if (!imagePath) continue;
    flares.push({
      id: item.id,
      title: clip(item.body, "Flare", 160),
      description: clip(item.alt, "", 200),
      row: "flares",
      imagePath,
      frame: "4:5",
    });
  }
  return flares;
}

/** A Flare is a real 4:5 photograph. Stories stay 9:16 video. Other photos are left out. */
export function isFourByFive(item: Pick<PublicMediaItem, "aspectRatio" | "width" | "height">) {
  if (item.aspectRatio === "4:5") return true;
  const { width, height } = item;
  if (typeof width !== "number" || typeof height !== "number") return false;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1080 || height < 1350) return false;
  return Math.abs(width / height - 4 / 5) < 0.02;
}

function publicPath(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("..")) return null;
  return value;
}

function clip(value: string, fallback: string, maximum: number) {
  const normalized = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  return normalized.slice(0, maximum) || fallback;
}
