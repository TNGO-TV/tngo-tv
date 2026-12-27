import { broadcastHls } from "../../app/live/broadcast";
import type { ChannelFilm, ChannelProduct } from "../domain/live-shopping";
import { logError } from "./log";
import { listPublicWatchFilms } from "./public-watch-film";

const CATALOGUE = "https://zinzan.tervory.com/v1/zinzan/storefront/catalog";
const FRESH_MS = 5 * 60_000;
/** After a failed read, pages stop waiting on Zin.Zan for this long. */
const RETRY_MS = 60_000;

/** Zin.Zan's products and the published TNGO film that shows each one. The words are TNGO's; the
 * price always comes from Zin.Zan, so it is never typed in twice. */
const PRODUCTS = [
  {
    id: "ARCHON-TYPE-B",
    filmId: "media_af91edff-37ae-4715-b979-8339291957bf",
    summary: "9mm striker-fired pistol with a 4.3 in barrel and 15+1 capacity.",
  },
  {
    id: "POF-P415-EDGE",
    filmId: "media_71a1e48d-d1b7-40ac-b5e4-5b2a53170aa7",
    summary: "5.56 NATO short-stroke piston rifle with a 16.5 in nitride barrel.",
  },
  {
    id: "POF-RENEGADE-PLUS",
    filmId: "media_a483ac4b-9045-4b2e-9fcf-541090901288",
    summary: "5.56 NATO direct-impingement rifle with a nine-position gas block.",
  },
];

type Listing = Pick<ChannelProduct, "name" | "brand" | "priceMinor" | "currency" | "requiresFfl">;

/** Zin.Zan's answer, read field by field: a listing without a real price is left out. */
export function readCatalogue(body: unknown): Map<string, Listing> {
  const listings = new Map<string, Listing>();
  const videos = (body as { videos?: unknown } | null)?.videos;
  if (!Array.isArray(videos)) return listings;
  for (const video of videos) {
    if (!Array.isArray(video?.products)) continue;
    for (const product of video.products) {
      const currency = product?.price?.currency;
      if (
        typeof product?.id !== "string" ||
        typeof product.name !== "string" ||
        !product.name.trim() ||
        typeof product.brand !== "string" ||
        !Number.isSafeInteger(product.msrp_cents) ||
        product.msrp_cents <= 0 ||
        typeof currency !== "string" ||
        !/^[A-Z]{3}$/.test(currency)
      )
        continue;
      listings.set(product.id, {
        name: product.name.trim().slice(0, 120),
        brand: product.brand.trim().slice(0, 120),
        priceMinor: product.msrp_cents,
        currency,
        // Only a clear "no" means it can ship without a dealer.
        requiresFfl: product.requires_ffl !== false,
      });
    }
  }
  return listings;
}

let kept: { until: number; listings: Map<string, Listing> } | null = null;

async function catalogue() {
  if (kept && Date.now() < kept.until) return kept.listings;
  try {
    const response = await fetch(CATALOGUE, {
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(2000),
    });
    if (!response.ok) throw new Error("ZINZAN_CATALOGUE_UNAVAILABLE");
    const listings = readCatalogue(await response.json());
    kept = { until: Date.now() + FRESH_MS, listings };
  } catch (error) {
    // The films still play without prices; an old price is not shown.
    logError("live-shopping.catalogue", error);
    kept = { until: Date.now() + RETRY_MS, listings: new Map() };
  }
  return kept.listings;
}

/** The films on the channel. Those with a product come first. */
export async function liveShoppingFilms(): Promise<ChannelFilm[]> {
  const films = await listPublicWatchFilms();
  // Zin.Zan is asked only when a film that shows one of its products is published.
  const listings = films.some((film) => PRODUCTS.some((product) => product.filmId === film.id))
    ? await catalogue()
    : new Map<string, Listing>();
  const channel = films.flatMap((film): ChannelFilm[] => {
    if (!film.thumbnailPath) return [];
    const known = PRODUCTS.find((product) => product.filmId === film.id);
    const listing = known && listings.get(known.id);
    return [
      {
        id: film.id,
        title: film.title,
        brand: film.channelName,
        poster: film.thumbnailPath,
        durationMs: film.durationMs,
        ...(known && listing
          ? {
              product: {
                ...known,
                ...listing,
                href: `/brands/${encodeURIComponent(film.channelSlug)}`,
              },
            }
          : {}),
      },
    ];
  });
  const place = (film: ChannelFilm) =>
    film.product ? PRODUCTS.findIndex((product) => product.filmId === film.id) : PRODUCTS.length;
  return channel.sort((a, b) => place(a) - place(b)).slice(0, 8);
}

/** Resolve an editorially selected public broadcast before opening its room.
 * The room snapshot itself has no tenant field. Never authorize from a snapshot. */
export async function publicBroadcast(showId: string, read: typeof fetch = fetch) {
  if (typeof showId !== "string" || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(showId)) return null;
  const tenant_id = "tngo-official";
  try {
    const response = await read(
      "https://zinzan.tervory.com/v1/zinzan/live/shows?tenant_id=tngo-official",
      {
        cache: "no-store",
        credentials: "omit",
        redirect: "manual",
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("shows" in body) || !Array.isArray(body.shows))
      return null;
    const matches = body.shows.filter((row) => row?.show_id === showId);
    const [show] = matches;
    if (
      matches.length !== 1 ||
      show.tenant_id !== tenant_id ||
      show.status !== "live" ||
      !broadcastHls(show.stream_hls)
    )
      return null;
    return { show_id: showId, tenant_id };
  } catch (error) {
    logError("broadcast.catalogue", error);
    return null;
  }
}
