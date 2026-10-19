import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicWatchFilm, listPublicWatchFilms } from "../../../../lib/server/public-watch-film";
import { ShortFormViewer } from "../../../manufacturers/short-form-viewer";
import { AgeGateBoundary } from "../../../age-gate";
import { FilmPlayer } from "../../film-player";
import { FilmActions } from "../../film-actions";
import { FilmRow, TitleBars } from "../../watch-rows";
import { WatchShell } from "../../watch-shell";
import "../../frame.css";
import "../../watch.css";

export const dynamic = "force-dynamic";
type FilmPageProps = { params: Promise<{ itemId: string }>; searchParams?: Promise<{ tv?: string }> };

export async function generateMetadata({ params }: FilmPageProps): Promise<Metadata> {
  const { itemId } = await params;
  const film = await getPublicWatchFilm(itemId);
  if (!film) return {};
  const title = `${film.title} | ${film.channelName} | TNGO TV`;
  const description = film.description || undefined;
  const url = `https://tngo.tv/watch/films/${encodeURIComponent(film.id)}`;
  const images = film.artworkPath ? [`https://tngo.tv${film.artworkPath}`] : [];
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images },
    twitter: { card: images.length ? "summary_large_image" : "summary", title, description, images },
  };
}

/** More films from this film's own brand only; brands never mix. */
async function moreFilms(id: string, channelSlug: string) {
  try { return (await listPublicWatchFilms({ channelSlug })).filter(film => film.id !== id && film.channelSlug === channelSlug); }
  catch { return []; }
}

export default async function PublicFilmPage({ params, searchParams }: FilmPageProps) {
  const { itemId } = await params;
  const tv = (await searchParams)?.tv === "1";
  const film = await getPublicWatchFilm(itemId);
  if (!film) notFound();
  const channelHref = film.channelPath ?? `/brands/${encodeURIComponent(film.channelSlug)}`;
  const path = `/watch/films/${encodeURIComponent(film.id)}`;
  if (film.shortForm) return <WatchShell tv={tv}>
    <AgeGateBoundary />
    <main className="watchMain watchFilm">
      <h1 className="srOnly">{film.title}</h1>
      <ShortFormViewer id={film.id} title={film.title} channelSlug={film.channelSlug} channelName={film.channelName} playbackEndpoint={film.playbackEndpoint} captionsEndpoint={film.captionsEndpoint} catalogueEndpoint={film.catalogueEndpoint} channelPath={film.channelPath} />
      <FilmActions title={film.title} path={path} />
    </main>
  </WatchShell>;
  const more = await moreFilms(film.id, film.channelSlug);
  return <WatchShell tv={tv}>
    <AgeGateBoundary />
    <main className="watchMain watchFilm">
      <FilmPlayer title={film.title} captionsEndpoint={film.captionsEndpoint}
        endpoint={film.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`} />
      <div className="watchFilmHead">
        <Link className="watchFilmName" href={channelHref} aria-label={film.channelName} data-tv-focus=""><span className="watchBrandMark" aria-hidden="true" /><TitleBars lines={1} size="hero" /></Link>
        <h1 className="srOnly">{film.title}</h1>
        <FilmActions title={film.title} path={path} />
      </div>
      <FilmRow id="watch-more-films" films={more} />
    </main>
  </WatchShell>;
}
