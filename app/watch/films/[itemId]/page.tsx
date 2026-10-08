import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicWatchFilm } from "../../../../lib/server/public-watch-film";
import { ShortFormViewer } from "../../../manufacturers/short-form-viewer";
import { CourseVideo } from "../../../academy/course-video";
import { SiteHeader } from "../../../site-header";
import { AgeGateBoundary } from "../../../age-gate";

export const dynamic = "force-dynamic";
type FilmPageProps = { params: Promise<{ itemId: string }> };

export async function generateMetadata({ params }: FilmPageProps): Promise<Metadata> {
  const { itemId } = await params;
  const film = await getPublicWatchFilm(itemId);
  if (!film) return {};
  const title = `${film.title} | ${film.channelName} | TNGO TV`;
  const description = film.description || film.disclosure;
  const url = `https://tngo.tv/watch/films/${encodeURIComponent(film.id)}`;
  const images = film.artworkPath ? [`https://tngo.tv${film.artworkPath}`] : [];
  return {
    title, description, alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images },
    twitter: { card: images.length ? "summary_large_image" : "summary", title, description, images },
  };
}

export default async function PublicFilmPage({ params }: FilmPageProps) {
  const { itemId } = await params;
  const film = await getPublicWatchFilm(itemId);
  if (!film) notFound();
  return <>
    <AgeGateBoundary /><SiteHeader />
    <main className="watchPage">
      <header className="watchIntro">
        <div><p className="eyebrow">{film.channelName} · {film.shortForm ? "SHORT-FORM VIDEO" : "OFFICIAL FILM"}</p><h1>{film.title}</h1></div>
        <Link href={film.channelPath ?? `/brands/${encodeURIComponent(film.channelSlug)}`}>Visit official channel ↗</Link>
      </header>
      {film.shortForm ? <ShortFormViewer id={film.id} title={film.title} channelSlug={film.channelSlug} channelName={film.channelName} poster={film.artworkPath ?? undefined} playbackEndpoint={film.playbackEndpoint} captionsEndpoint={film.captionsEndpoint} catalogueEndpoint={film.catalogueEndpoint} channelPath={film.channelPath} /> : <section aria-label={`Watch ${film.title}`}>
        <CourseVideo title={film.title} poster={film.artworkPath ?? undefined} endpoint={film.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`} captionsEndpoint={film.captionsEndpoint} />
      </section>}
      {film.description && <p style={{ whiteSpace: "pre-line" }}>{film.description}</p>}
      <p>{film.disclosure}</p>
      <nav className="watchReturn" aria-label="More films">
        <Link href={film.channelPath ?? `/watch?channel=${encodeURIComponent(film.channelSlug)}`}>More from {film.channelName} →</Link>
        <Link href="/watch">Browse films →</Link>
      </nav>
    </main>
  </>;
}
