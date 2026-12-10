import { logError } from "./log";
import { listPublicWatchFilms, type PublicWatchFilm } from "./public-watch-film";
import { listPublicCreatorWatchFilms } from "./public-creator-film";
import { getCustomerContext } from "./customer-context";
import {
  getWatchFeaturedMediaId,
  listAcademyFreeVideos,
  listFollowedChannelSlugs,
  type AcademyFreeVideo,
} from "./watch-curation";

/**
 * Watch is films only: long-form 16:9 films from verified brands and creators. Flares and
 * short-form Stories belong to Social and are never listed here. Each video source keeps its own
 * approval, rights and signed-playback checks.
 */
export async function watchCatalogue(channelSlug: string | null) {
  const slug =
    channelSlug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(channelSlug) && channelSlug.length <= 100
      ? channelSlug
      : null;
  const accountUserId = getCustomerContext()?.user?.accountUserId ?? null;
  const [results, featuredMediaId, followedSlugs, academyFreeVideos] = await Promise.all([
    Promise.allSettled([
      listPublicWatchFilms({ channelSlug: slug }),
      listPublicCreatorWatchFilms(slug),
    ]),
    slug ? Promise.resolve(null) : getWatchFeaturedMediaId(),
    slug ? Promise.resolve([] as string[]) : listFollowedChannelSlugs(accountUserId),
    slug ? Promise.resolve([] as AcademyFreeVideo[]) : listAcademyFreeVideos(),
  ]);
  const scopes = ["public.watch.brand-films", "public.watch.creator-films"];
  results.forEach((result, index) => {
    if (result.status !== "rejected") return;
    const error = result.reason;
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError(scopes[index], error);
    }
  });
  const films: PublicWatchFilm[] = [
    ...(results[0].status === "fulfilled" ? results[0].value : []),
    ...(results[1].status === "fulfilled" ? results[1].value : []),
  ].filter((film) => !film.shortForm && film.thumbnailPath);
  return {
    films,
    featuredMediaId,
    followedSlugs,
    academyFreeVideos,
    failed: results.some((result) => result.status === "rejected"),
    channelSlug: slug,
  };
}
