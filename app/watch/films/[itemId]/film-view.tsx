"use client";
import Link from "next/link";
import { FilmPlayer } from "../../film-player";
import { FilmActions } from "../../film-actions";
import { usePublishedShopping } from "./published-shopping";

/** The film's player, title, channel and actions. Zin.Zan product dots join the player when the
 * film has published shopping. */
export function FilmView({
  film,
}: {
  film: {
    id: string;
    title: string;
    channelName: string;
    channelHref: string;
    endpoint: string;
    captionsEndpoint?: string;
    poster?: string;
  };
}) {
  const zinzan = usePublishedShopping(film.id, true);
  return (
    <>
      <FilmPlayer
        className="wxPlayer publishedFilm"
        title={film.title}
        progressEndpoint={"/api/v1/watch/progress?film=" + encodeURIComponent(film.id)}
        captionsEndpoint={film.captionsEndpoint}
        endpoint={film.endpoint}
        poster={film.poster}
        priorityPoster
        zinzan={zinzan}
        details={
          <div className="wxFilmIdentity">
            <h1>{film.title}</h1>
            <Link prefetch={false} href={film.channelHref} data-tv-focus="">
              {film.channelName}
            </Link>
          </div>
        }
      />
      <FilmActions
        key={film.id}
        title={film.title}
        path={`/watch/films/${encodeURIComponent(film.id)}`}
        filmId={film.id}
      />
    </>
  );
}
