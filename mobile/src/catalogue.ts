import { localPath, realTitle } from "./site-data.ts";
import { AppError } from "./contracts.ts";

export type BrandCard = { slug: string; name: string };
export type FilmCard = {
  id: string;
  title: string;
  description: string;
  row: "films" | "stories";
  orientation: "landscape" | "portrait";
  playbackPath: string;
  artworkPath: string | null;
  watchPath: string | null;
};
export type FlareCard = {
  id: string;
  title: string;
  description: string;
  row: "flares";
  imagePath: string;
  frame: "4:5";
};
export type BrandPage = {
  slug: string;
  name: string;
  disclosure: string;
  films: FilmCard[];
  stories: FilmCard[];
  flares: FlareCard[];
};
export type FilmPage = {
  brandSlug: string;
  brandName: string;
  film: FilmCard;
  upNext: { id: string; title: string; row: "films" | "stories" }[];
};

const id = /^[A-Za-z0-9_-]{1,80}$/;
const slug = /^[a-z0-9-]{1,80}$/;

export function isProofResearchChannel(slug: unknown, name: unknown): boolean {
  return [slug, name].some(
    (value) => typeof value === "string" && /^proof[-_\s]*research$/i.test(value.trim()),
  );
}

export function parseBrands(data: unknown): BrandCard[] {
  const brands = record(data).brands;
  if (!Array.isArray(brands)) throw new AppError("INVALID_RESPONSE");
  return brands
    .filter(
      (item) =>
        realTitle(record(item).name) &&
        !isProofResearchChannel(record(item).slug, record(item).name),
    )
    .map((item) => {
      const brand = record(item);
      if (typeof brand.slug !== "string" || !slug.test(brand.slug))
        throw new AppError("INVALID_RESPONSE");
      if (typeof brand.name !== "string" || !brand.name.trim())
        throw new AppError("INVALID_RESPONSE");
      return { slug: brand.slug, name: brand.name };
    });
}

export function parseBrand(data: unknown): BrandPage {
  const body = record(data);
  if (isProofResearchChannel(body.slug, body.name)) throw new AppError("NOT_FOUND");
  if (typeof body.slug !== "string" || !slug.test(body.slug))
    throw new AppError("INVALID_RESPONSE");
  if (typeof body.name !== "string" || !body.name.trim()) throw new AppError("INVALID_RESPONSE");
  return {
    slug: body.slug,
    name: body.name,
    disclosure: typeof body.disclosure === "string" ? body.disclosure : "",
    films: array(body.films)
      .filter((item) => realTitle(record(item).title))
      .map((item) => film(item, "films")),
    stories: array(body.stories)
      .filter((item) => realTitle(record(item).title))
      .map((item) => film(item, "stories")),
    flares: array(body.flares)
      .filter((item) => realTitle(record(item).title))
      .map(flare),
  };
}

export function parseFilm(data: unknown): FilmPage {
  const body = record(data);
  if (isProofResearchChannel(body.brandSlug, body.brandName)) throw new AppError("NOT_FOUND");
  const filmCard = film(body.film, undefined);
  const upNext = array(body.upNext)
    .filter((item) => realTitle(record(item).title))
    .map((item) => {
      const next = record(item);
      if (typeof next.id !== "string" || !id.test(next.id)) throw new AppError("INVALID_RESPONSE");
      let row: "films" | "stories";
      if (next.row === "films") row = "films";
      else if (next.row === "stories") row = "stories";
      else throw new AppError("INVALID_RESPONSE");
      if (typeof next.title !== "string") throw new AppError("INVALID_RESPONSE");
      return { id: next.id, title: next.title, row };
    });
  if (typeof body.brandSlug !== "string" || !slug.test(body.brandSlug))
    throw new AppError("INVALID_RESPONSE");
  if (typeof body.brandName !== "string") throw new AppError("INVALID_RESPONSE");
  return {
    brandSlug: body.brandSlug,
    brandName: body.brandName,
    film: filmCard,
    upNext,
  };
}

export function parseManifest(data: unknown) {
  const body = record(data);
  const manifest = body.manifestUrl;
  if (body.kind !== "stream_hls" || typeof manifest !== "string")
    throw new AppError("INVALID_RESPONSE");
  const url = new URL(manifest);
  const mux =
    url.hostname === "stream.mux.com" &&
    Boolean(url.searchParams.get("token")) &&
    url.pathname.endsWith(".m3u8");
  if (url.protocol !== "https:" || url.username || url.password || !mux)
    throw new AppError("INVALID_RESPONSE");
  return manifest;
}

function film(value: unknown, expected: "films" | "stories" | undefined): FilmCard {
  const item = record(value);
  if (typeof item.id !== "string" || !id.test(item.id)) throw new AppError("INVALID_RESPONSE");
  if (item.row !== "films" && item.row !== "stories") throw new AppError("INVALID_RESPONSE");
  if (expected && item.row !== expected) throw new AppError("INVALID_RESPONSE");
  if (
    !realTitle(item.title) ||
    typeof item.title !== "string" ||
    typeof item.playbackPath !== "string"
  )
    throw new AppError("INVALID_RESPONSE");
  if (item.playbackPath !== `/api/mobile/v1/films/${item.id}/playback`)
    throw new AppError("INVALID_RESPONSE");
  const watchPath = item.watchPath === `/watch/films/${item.id}` ? item.watchPath : null;
  return {
    id: item.id,
    title: item.title,
    description: typeof item.description === "string" ? item.description : "",
    row: item.row,
    orientation: item.row === "stories" ? "portrait" : "landscape",
    playbackPath: item.playbackPath,
    artworkPath: localPath(item.artworkPath),
    watchPath,
  };
}

function flare(value: unknown): FlareCard {
  const item = record(value);
  if (typeof item.id !== "string" || !id.test(item.id)) throw new AppError("INVALID_RESPONSE");
  if (item.frame !== "4:5" || !localPath(item.imagePath)) {
    throw new AppError("INVALID_RESPONSE");
  }
  if (typeof item.title !== "string") throw new AppError("INVALID_RESPONSE");
  return {
    id: item.id,
    title: item.title,
    description: typeof item.description === "string" ? item.description : "",
    row: "flares",
    imagePath: localPath(item.imagePath)!,
    frame: "4:5",
  };
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new AppError("INVALID_RESPONSE");
  return value as Record<string, unknown>;
}

function array(value: unknown) {
  if (!Array.isArray(value)) throw new AppError("INVALID_RESPONSE");
  return value;
}
