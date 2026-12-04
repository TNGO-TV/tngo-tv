// Homepage media tiles: the card wheel and the Films, Stories and Flares rows.
// Tiles come from the official brand catalogue (/api/v1/channels/{slug}/official-media)
// and the homepage edition. A tile without artwork is an empty panel at the exact ratio.

export type HomeTileKind = "film" | "story" | "flare" | "brand";

export type HomeTile = {
  id: string;
  kind: HomeTileKind;
  title: string;
  /** Brand or channel name shown under the title. */
  brand: string;
  image: string | null;
  alt: string;
  href: string | null;
};

export type HomeBrand = {
  id: string;
  slug: string;
  name: string;
  href: string;
  /** Portrait still used on the card wheel (4:5 card, cover). */
  wheelImage: string;
  /** Landscape still behind the brand card in Features (16:9 card, cover). */
  cardImage: string;
  /** The brand's white logo, centred on its card. */
  logo: string;
};

/** The four official brand channels, in homepage order. Images are the brands' own repo media. */
export const HOME_BRANDS: readonly HomeBrand[] = Object.freeze([
  {
    id: "pof",
    slug: "pof-usa",
    name: "POF USA",
    href: "/brands/pof-usa",
    wheelImage: "/brands/pof/media/pof-rifle-industrial.webp",
    cardImage: "/brands/pof/media/pof-rifle-mountain-rock.webp",
    logo: "/brands/pof/pof-horizontal-white.png",
  },
  {
    id: "hardy",
    slug: "hardy-rifles",
    name: "Hardy Rifles",
    href: "/brands/hardy-rifles",
    wheelImage: "/brands/hardy/media/hardy-project-x-key-art.webp",
    cardImage: "/brands/hardy/media/hardy-hybrid-studio-rifles.webp",
    logo: "/hardy/hardy-logo-white.png",
  },
  {
    id: "archon",
    slug: "archon-firearms",
    name: "Archon Firearms",
    href: "/brands/archon-firearms",
    wheelImage: "/brands/archon/media/archon-type-b-handling-portrait.webp",
    cardImage: "/brands/archon/media/archon-pistol-lineup-red.webp",
    logo: "/brands/archon/archon-wordmark-white-transparent.png",
  },
  {
    id: "grayboe",
    slug: "grayboe-rifle-stocks",
    name: "Grayboe",
    href: "/brands/grayboe-rifle-stocks",
    wheelImage: "/brands/grayboe/media/grayboe-phoenix-2-forest.webp",
    cardImage: "/brands/grayboe/media/grayboe-phoenix-2-forest.webp",
    logo: "/brands/grayboe/grayboe-wordmark-white.png",
  },
]);

export const homeBrand = (idOrSlug: string) =>
  HOME_BRANDS.find((brand) => brand.id === idOrSlug || brand.slug === idOrSlug);

export function brandTiles(): HomeTile[] {
  return HOME_BRANDS.map((brand) => ({
    id: `brand-${brand.id}`,
    kind: "brand",
    title: brand.name,
    brand: "",
    image: brand.wheelImage,
    alt: brand.name,
    href: brand.href,
  }));
}

/** One item from the official-media API, as much of it as the homepage reads. */
export type CatalogItem = {
  id?: unknown;
  title?: unknown;
  mediaKind?: unknown;
  orientation?: unknown;
  shortForm?: unknown;
  cardArtworkPath?: unknown;
  watchPagePath?: unknown;
};

const text = (value: unknown) =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
const localPath = (value: unknown) =>
  typeof value === "string" && /^\/(?!\/)[^\s\\]*$/.test(value) ? value : null;

/** Maps a brand's official videos to Films (landscape) and Stories (portrait or short form). */
export function catalogTiles(
  brand: HomeBrand,
  items: CatalogItem[],
): { films: HomeTile[]; stories: HomeTile[] } {
  const films: HomeTile[] = [],
    stories: HomeTile[] = [];
  for (const item of items) {
    if (item.mediaKind !== "video") continue;
    const id = text(item.id),
      title = text(item.title);
    if (!id || !title) continue;
    const story = item.orientation === "portrait" || item.shortForm === true;
    const tile: HomeTile = {
      id: `${brand.id}-${id}`,
      kind: story ? "story" : "film",
      title,
      brand: brand.name,
      image: localPath(item.cardArtworkPath),
      alt: title,
      href: localPath(item.watchPagePath) ?? brand.href,
    };
    (story ? stories : films).push(tile);
  }
  return { films, stories };
}

/** Row lengths on the homepage (laptop Figma: Films 5, Stories 6, Flares 6); empty slots keep the layout at the right ratio. */
export const HOME_ROW_SLOTS = { film: 5, story: 6, flare: 6 } as const;
/** The wheel always draws at least this many cards so the arc stays full. */
export const WHEEL_MIN_CARDS = 11;

/** Repeats a list to fill the wheel; repeated cards are marked as copies. */
export function wheelSlots<T>(
  items: T[],
  minimum = WHEEL_MIN_CARDS,
): Array<{ item: T | null; source: number; copy: boolean }> {
  if (!items.length)
    return Array.from({ length: minimum }, (_, index) => ({
      item: null,
      source: index,
      copy: index > 0,
    }));
  const length = Math.max(minimum, items.length);
  return Array.from({ length }, (_, index) => ({
    item: items[index % items.length],
    source: index % items.length,
    copy: index >= items.length,
  }));
}

/** Shortest signed distance from position to index on a ring of the given size. */
export function ringOffset(index: number, position: number, size: number) {
  let offset = (index - position) % size;
  if (offset > size / 2) offset -= size;
  if (offset < -size / 2) offset += size;
  return offset;
}
