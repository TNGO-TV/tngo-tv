import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicWatchFilm, listPublicWatchFilms } from "../../../../lib/server/public-watch-film";
import { AgeGateBoundary } from "../../../age-gate";
import { FilmPlayer } from "../../film-player";
import { FilmActions } from "../../film-actions";
import { Bars, Rail, Section } from "../../watch-ui";
import { WatchShell } from "../../watch-shell";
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
  const endpoint = film.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`;
  const more = film.shortForm ? [] : await moreFilms(film.id, film.channelSlug);
  // Brief: player, then brand mark + title bars with Flip/Hit/Miss/Bunker, then this brand's Films.
  // Stories (9:16) use the same player at their own size.
  return <WatchShell tv={tv}>
    <AgeGateBoundary />
    <main className={`wxMain wxFilm${film.shortForm ? " wxFilm-story" : ""}`}>
      <h1 className="srOnly">{film.title}</h1>
      <FilmPlayer className={film.shortForm ? "wxPlayer wxPlayer-story" : "wxPlayer"} title={film.title} captionsEndpoint={film.captionsEndpoint} endpoint={endpoint} />
      <div className="wxFilmHead">
        <Link className="wxBrandHead" href={channelHref} aria-label={film.channelName} data-tv-focus=""><span className="wxMark wxMark-film" aria-hidden="true" /><Bars lines={1} size="hero" /></Link>
        <FilmActions title={film.title} path={path} />
      </div>
      {more.length ? <Section heading="Films" more={`/watch?channel=${encodeURIComponent(film.channelSlug)}`}><Rail id="watch-more-films" films={more} /></Section> : null}
    </main>
  </WatchShell>;
}
