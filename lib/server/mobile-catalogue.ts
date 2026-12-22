import { GET as listFoundingBrands } from "../../app/api/v1/channels/founding-brands/route";
import { GET as listOfficialMedia } from "../../app/api/v1/channels/[slug]/official-media/route";
import { listPublicFlares } from "./brand-flares";
import {
  mobileBrandRows,
  mobilePublishedFlares,
  type MobileFilm,
  type PublicMediaItem,
} from "../domain/mobile-catalogue";
import { getD1 } from "../../db";
import { listD1PublishedCourses } from "./academy-d1";
import { getPublishedCreatorProfiles } from "./creator-public-profiles";
import { logError } from "./log";
import {
  creatorDirectoryFilms,
  getPublicCreatorFilm,
  getPublicCreatorFilms,
} from "./public-creator-film";
import {
  getPublicShortFormPage,
  listPublicWatchFilms,
  type PublicWatchFilm,
} from "./public-watch-film";

export type BrandSummary = { slug: string; name: string; banner?: string | null };

export async function loadMobileCatalogue() {
  const [brands, published] = await Promise.all([
    loadFoundingBrandSummaries(),
    listD1PublishedCourses(),
  ]);
  return {
    brands: brands.map(({ slug, name }) => ({ slug, name })),
    courses: published.map((course) => ({
      id: course.id,
      slug: course.slug,
      title: course.title,
      channel: course.academyChannelSlug,
      accessModel: course.accessModel,
      priceMinor: course.priceMinor,
      currency: course.currency,
    })),
  };
}

export async function loadMobileBrand(slug: string, known?: readonly BrandSummary[]) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const summaries = known ?? (await loadFoundingBrandSummaries());
  const summary = summaries.find((brand) => brand.slug === slug);
  if (!summary) return null;
  const [response, stills, board] = await Promise.all([
    listOfficialMedia(new Request(`https://tngo.local/api/v1/channels/${slug}/official-media`), {
      params: Promise.resolve({ slug }),
    }),
    filmStills(slug),
    listPublicFlares(slug).then(mobilePublishedFlares),
  ]);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("MOBILE_BRAND_UNAVAILABLE");
  const body = (await response.json()) as {
    channel?: { disclosure?: unknown; name?: unknown };
    items?: unknown;
  };
  const items = Array.isArray(body.items) ? body.items.flatMap(asPublicItem) : [];
  const rows = mobileBrandRows(items, stills);
  const seen = new Set(rows.flares.map((item) => item.id));
  return {
    slug: summary.slug,
    name: summary.name,
    disclosure: clip(body.channel?.disclosure, 500),
    // A film with no still of its own yet shows its channel banner, which has the same shape.
    films: rows.films.map((film) => ({
      ...film,
      artworkPath: film.artworkPath ?? summary.banner ?? null,
    })),
    stories: rows.stories,
    flares: [...board.filter((item) => !seen.has(item.id)), ...rows.flares],
  };
}

export async function loadMobileFilm(filmId: string) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(filmId)) return null;
  const [summaries, owner] = await Promise.all([loadFoundingBrandSummaries(), filmChannel(filmId)]);
  const brands = summaries.filter((brand) => brand.slug === owner);
  for (const summary of brands) {
    const brand = await loadMobileBrand(summary.slug, summaries);
    if (!brand) continue;
    const films = [...brand.films, ...brand.stories];
    const film = films.find((item) => item.id === filmId);
    if (!film) continue;
    return {
      brandSlug: brand.slug,
      brandName: brand.name,
      film,
      upNext: films
        .filter((item) => item.row === film.row && item.id !== film.id)
        .slice(0, 8)
        .map(({ id, title, row, artworkPath }) => ({ id, title, row, artworkPath })),
    };
  }
  return loadCreatorFilm(filmId);
}

/** The people behind TNGO: published Pro Squad channels with their films and Stories. */
export async function loadMobileSquad() {
  const profiles = await getPublishedCreatorProfiles();
  const films = await creatorDirectoryFilms(profiles);
  return {
    members: profiles.map((profile) => {
      const own = films.filter((film) => film.channelSlug === profile.slug).flatMap(creatorFilm);
      return {
        slug: profile.slug,
        name: clip(profile.name, 120),
        description: clip(profile.description, 500),
        disclosure: clip(profile.disclosure, 500),
        logo: profile.logo.image || null,
        image: profile.hero.image || null,
        phoneImage: profile.hero.mobileImage || null,
        channelPath: profile.channelPath,
        films: own.filter((film) => film.row === "films"),
        stories: own.filter((film) => film.row === "stories"),
      };
    }),
  };
}

/** Whether a film belongs to a Pro Squad channel, which has its own signed playback route. */
export async function isCreatorFilm(filmId: string) {
  return !(await filmChannel(filmId)) && Boolean(await getPublicCreatorFilm(filmId));
}

async function loadCreatorFilm(filmId: string) {
  const record = await getPublicCreatorFilm(filmId);
  const [film] = record ? creatorFilm(record) : [];
  if (!record || !film) return null;
  const more = (await getPublicCreatorFilms(record.channelSlug)).flatMap(creatorFilm);
  return {
    brandSlug: record.channelSlug,
    brandName: clip(record.channelName, 120),
    film,
    upNext: more
      .filter((item) => item.row === film.row && item.id !== film.id)
      .slice(0, 8)
      .map(({ id, title, row, artworkPath }) => ({ id, title, row, artworkPath })),
  };
}

function creatorFilm(film: PublicWatchFilm): MobileFilm[] {
  const title = clip(film.title, 160);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(film.id) || !title) return [];
  return [
    {
      id: film.id,
      title,
      description: clip(film.description, 500),
      row: film.shortForm ? "stories" : "films",
      orientation: film.shortForm ? "portrait" : "landscape",
      playbackPath: `/api/mobile/v1/films/${film.id}/playback`,
      artworkPath: still(film) ?? (film.shortForm ? null : film.artworkPath),
      watchPath: `/watch/films/${film.id}`,
    },
  ];
}

const still = (film: PublicWatchFilm) =>
  film.thumbnailPath ? `${film.thumbnailPath}&width=800` : null;

/** Pictures from the films themselves. A channel still opens with its own artwork if this read fails. */
async function filmStills(slug: string) {
  const stills = new Map<string, string>();
  const reads = await Promise.allSettled([
    listPublicWatchFilms({ channelSlug: slug }),
    getPublicShortFormPage(slug, null).then((page) => page.items),
  ]);
  for (const read of reads) {
    if (read.status === "rejected") {
      if (!(
        read.reason instanceof Error && read.reason.message === "SHORT_FORM_PLAYBACK_UNAVAILABLE"
      ))
        logError("public.mobile.stills", read.reason);
      continue;
    }
    for (const film of read.value) {
      const path = still(film);
      if (path) stills.set(film.id, path);
    }
  }
  return stills;
}

/** The brand channel that holds a film, so one film never reads every channel. */
async function filmChannel(filmId: string) {
  const row = await getD1()
    .prepare(
      `SELECT c.slug AS slug FROM official_channel_media m
       JOIN channels c ON c.id=m.channel_id AND c.organization_id=m.organization_id
       WHERE m.id=? AND m.organization_id='org_tngo'`,
    )
    .bind(filmId)
    .first<{ slug: string }>();
  return row?.slug ?? null;
}

async function loadFoundingBrandSummaries(): Promise<BrandSummary[]> {
  const response = await listFoundingBrands();
  if (!response.ok) throw new Error("MOBILE_CATALOGUE_UNAVAILABLE");
  const body = (await response.json()) as { channels?: unknown };
  if (!Array.isArray(body.channels)) throw new Error("MOBILE_CATALOGUE_UNAVAILABLE");
  return body.channels.flatMap((channel) => {
    if (!channel || typeof channel !== "object") return [];
    const slug = clip((channel as { slug?: unknown }).slug, 80);
    const name = clip((channel as { name?: unknown }).name, 120);
    if (!/^[a-z0-9-]{1,80}$/.test(slug) || !name) return [];
    const banner = (channel as { hero?: { image?: unknown } }).hero?.image;
    const local = typeof banner === "string" && /^\/(?!\/)[^\s\\]+$/.test(banner);
    return [{ slug, name, banner: local ? banner : null }];
  });
}

function asPublicItem(value: unknown): PublicMediaItem[] {
  if (!value || typeof value !== "object") return [];
  const item = value as Record<string, unknown>;
  const id = clip(item.id, 80);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return [];
  return [
    {
      id,
      title: clip(item.title, 160),
      description: clip(item.description, 500),
      mediaKind: item.mediaKind === "image" ? "image" : item.mediaKind === "video" ? "video" : "",
      orientation: typeof item.orientation === "string" ? item.orientation : "unknown",
      shortForm: item.shortForm === true,
      playbackStatus: item.playbackStatus === "ready" ? "ready" : "preparing",
      playbackKind: item.playbackKind === "stream_hls" ? "stream_hls" : null,
      cardArtworkPath: typeof item.cardArtworkPath === "string" ? item.cardArtworkPath : null,
      localPreviewPath: typeof item.localPreviewPath === "string" ? item.localPreviewPath : null,
      watchPagePath: typeof item.watchPagePath === "string" ? item.watchPagePath : null,
      width: numberOrUndefined(item.width),
      height: numberOrUndefined(item.height),
      aspectRatio: item.aspectRatio === "4:5" ? "4:5" : undefined,
    },
  ];
}

function numberOrUndefined(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function clip(value: unknown, maximum: number) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximum);
}
