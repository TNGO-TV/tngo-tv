import { GET as listFoundingBrands } from "../../app/api/v1/channels/founding-brands/route";
import { GET as listOfficialMedia } from "../../app/api/v1/channels/[slug]/official-media/route";
import { listPublicFlares } from "./brand-flares";
import { mobileBrandRows, mobilePublishedFlares, type PublicMediaItem } from "../domain/mobile-catalogue";
import { listD1PublishedCourses } from './academy-d1';

export type BrandSummary = { slug: string; name: string };

export async function loadMobileCatalogue() {
  const [brands, published] = await Promise.all([loadFoundingBrandSummaries(), listD1PublishedCourses()]);
  return { brands, courses: published.map(course => ({ id: course.id, slug: course.slug, title: course.title, channel: course.academyChannelSlug, accessModel: course.accessModel, priceMinor: course.priceMinor, currency: course.currency })) };
}

export async function loadMobileBrand(slug: string, known?: readonly BrandSummary[]) {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const summaries = known ?? await loadFoundingBrandSummaries();
  const summary = summaries.find((brand) => brand.slug === slug);
  if (!summary) return null;
  const response = await listOfficialMedia(
    new Request(`https://tngo.local/api/v1/channels/${slug}/official-media`),
    { params: Promise.resolve({ slug }) },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("MOBILE_BRAND_UNAVAILABLE");
  const body = await response.json() as { channel?: { disclosure?: unknown; name?: unknown }; items?: unknown };
  const items = Array.isArray(body.items) ? body.items.flatMap(asPublicItem) : [];
  const rows = mobileBrandRows(items);
  const board = mobilePublishedFlares(await listPublicFlares(slug));
  const seen = new Set(rows.flares.map((item) => item.id));
  return {
    slug: summary.slug,
    name: summary.name,
    disclosure: clip(body.channel?.disclosure, 500),
    films: rows.films,
    stories: rows.stories,
    flares: [...board.filter((item) => !seen.has(item.id)), ...rows.flares],
  };
}

export async function loadMobileFilm(filmId: string) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(filmId)) return null;
  const brands = await loadFoundingBrandSummaries();
  for (const summary of brands) {
    const brand = await loadMobileBrand(summary.slug, brands);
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
        .map(({ id, title, row }) => ({ id, title, row })),
    };
  }
  return null;
}

async function loadFoundingBrandSummaries(): Promise<BrandSummary[]> {
  const response = await listFoundingBrands();
  if (!response.ok) throw new Error("MOBILE_CATALOGUE_UNAVAILABLE");
  const body = await response.json() as { channels?: unknown };
  if (!Array.isArray(body.channels)) throw new Error("MOBILE_CATALOGUE_UNAVAILABLE");
  return body.channels.flatMap((channel) => {
    if (!channel || typeof channel !== "object") return [];
    const slug = clip((channel as { slug?: unknown }).slug, 80);
    const name = clip((channel as { name?: unknown }).name, 120);
    if (!/^[a-z0-9-]{1,80}$/.test(slug) || !name) return [];
    return [{ slug, name }];
  });
}

function asPublicItem(value: unknown): PublicMediaItem[] {
  if (!value || typeof value !== "object") return [];
  const item = value as Record<string, unknown>;
  const id = clip(item.id, 80);
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return [];
  return [{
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
  }];
}

function numberOrUndefined(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function clip(value: unknown, maximum: number) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, maximum);
}
