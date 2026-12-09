import { logError } from "./log";
import { listPublicWatchFilms, type PublicWatchFilm } from "./public-watch-film";
import { listPublicCreatorWatchFilms } from "./public-creator-film";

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
  const results = await Promise.allSettled([
    listPublicWatchFilms({ channelSlug: slug }),
    listPublicCreatorWatchFilms(slug),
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
    failed: results.some((result) => result.status === "rejected"),
    channelSlug: slug,
  };
}
