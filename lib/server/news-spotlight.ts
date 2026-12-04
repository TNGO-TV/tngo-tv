import { logError } from "./log";
import { getPublicWatchFilm, type PublicWatchFilm } from "./public-watch-film";
import { listPublicFlares, type PublicFlare } from "./brand-flares";
import type { NewsArticleRecord, NewsBlock } from "../domain/news";
export type SpotlightMedia = {
  review: PublicWatchFilm | null;
  stories: PublicWatchFilm[];
  flares: PublicFlare[];
  brandHref: string | null;
};
function ids(json?: string): string[] {
  try {
    const a = JSON.parse(json ?? "[]");
    return Array.isArray(a)
      ? a
          .filter((id): id is string => typeof id === "string" && /^[a-zA-Z0-9_-]{1,160}$/.test(id))
          .slice(0, 20)
      : [];
  } catch {
    return [];
  }
}
function articleLinks(article: NewsArticleRecord) {
  const links: URL[] = [];
  try {
    const blocks = JSON.parse(article.bodyJson ?? "[]") as NewsBlock[];
    for (const block of blocks) {
      const spans = "spans" in block ? block.spans : "items" in block ? block.items.flat() : [];
      for (const span of spans)
        if (span.href) {
          try {
            const url = new URL(span.href);
            if (url.protocol === "https:" && ["tngo.tv"].includes(url.hostname)) links.push(url);
          } catch {
            /* Unsupported link. */
          }
        }
    }
  } catch {
    /* No published links. */
  }
  return links;
}
/** Explicit shooting-day links only. Existing public playback/rights gates still apply. */
export async function spotlightMedia(article: NewsArticleRecord): Promise<SpotlightMedia> {
  const empty: SpotlightMedia = {
    review: null,
    stories: [],
    flares: [],
    brandHref: null,
  };
  if (article.section !== "brand-spotlight") return empty;
  const links = articleLinks(article);
  const slug =
    article.brandSlug ??
    links.map((url) => url.pathname.match(/^\/brands\/([a-z0-9-]+)\/?$/)?.[1]).find(Boolean);
  if (!slug) return empty;
  const linkedFilms = links
    .map((url) => url.pathname.match(/^\/watch\/films\/([a-zA-Z0-9_-]+)\/?$/)?.[1])
    .filter((id): id is string => Boolean(id));
  const videoIds = [...new Set([...ids(article.storyIdsJson), ...linkedFilms])].slice(0, 20);
  const [review, stories, flares] = await Promise.all([
    article.reviewFilmId
      ? getPublicWatchFilm(article.reviewFilmId).catch((error) => {
          const failure = error as { name?: string; status?: number } | null;
          if (
            failure?.name !== "AbortError" &&
            !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
          ) {
            logError("public.news.review", error);
          }
          return null;
        })
      : null,
    Promise.all(
      videoIds.map((id) =>
        getPublicWatchFilm(id).catch((error) => {
          const failure = error as { name?: string; status?: number } | null;
          if (
            failure?.name !== "AbortError" &&
            !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
          ) {
            logError("public.news.stories", error);
          }
          return null;
        }),
      ),
    ),
    listPublicFlares(slug).catch((error) => {
      const failure = error as { name?: string; status?: number } | null;
      if (
        failure?.name !== "AbortError" &&
        !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
      ) {
        logError("public.news.flares", error);
      }
      return [];
    }),
  ]);
  const flareIds = new Set([
    ...ids(article.flareIdsJson),
    ...links
      .filter((url) => url.pathname === `/brands/${slug}` && url.hash.startsWith("#flare-"))
      .map((url) => url.hash.slice(7)),
  ]);
  const reviewFilm =
    review ??
    (!article.reviewFilmId
      ? stories.find((f) => f && f.channelSlug === slug && !f.shortForm)
      : null) ??
    null;
  return {
    review: reviewFilm?.channelSlug === slug && !reviewFilm.shortForm ? reviewFilm : null,
    stories: stories.filter((f): f is PublicWatchFilm =>
      Boolean(f && f.channelSlug === slug && f.shortForm),
    ),
    flares: flares.filter(
      (f) => flareIds.has(f.id) && Math.abs(f.width / f.height - 4 / 5) < 0.002,
    ),
    brandHref: `/brands/${encodeURIComponent(slug)}`,
  };
}
