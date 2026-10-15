import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicWatchFilm } from "../../../../lib/server/public-watch-film";
import { ShortFormViewer } from "../../../manufacturers/short-form-viewer";
import { CourseVideo } from "../../../academy/course-video";
import { AgeGateBoundary } from "../../../age-gate";
import "../../frame.css";

export const dynamic = "force-dynamic";
type FilmPageProps = { params: Promise<{ itemId: string }> };

const frameLinks = [
  ["/watch", "Watch"],
  ["/academy", "Academy"],
  ["/news", "News"],
  ["/shop", "Shop"],
] as const;

function FrameNav() {
  return <nav className="frameNav" aria-label="Primary">
    {frameLinks.map(([href, label]) => <Link key={href} href={href} aria-current={href === "/watch" ? "page" : undefined}>{label}</Link>)}
  </nav>;
}

function FilmFrame({ children }: { children: ReactNode }) {
  return <div className="framePage">
    <header className="frameHeader">
      <Link className="frameBrand" href="/" aria-label="TNGO TV home">
        <img className="frameWordmark" src="/branding/tngo-white.png" alt="TNGO" />
        <img className="frameMark" src="/branding/tngo-icon.png" alt="" />
      </Link>
      <details className="frameMenu">
        <summary>Menu</summary>
        <FrameNav />
      </details>
      <FrameNav />
    </header>
    <div className="frameAccent" aria-hidden="true" />
    {children}
    <footer className="frameFoot">
      <p>Built for Freedom. Built for Independence. Built for Shooters.</p>
      <p>© 2026 TNGO TV · 18+</p>
    </footer>
  </div>;
}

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
  const channelHref = film.channelPath ?? `/brands/${encodeURIComponent(film.channelSlug)}`;
  return <FilmFrame>
    <AgeGateBoundary />
    <main className="watchPage">
      <p className="frameKicker">{film.shortForm ? "SHORT-FORM VIDEO" : "OFFICIAL FILM"}</p>
      <h1>{film.title}</h1>
      {film.description ? <p className="frameLead">{film.description}</p> : null}
      {film.shortForm ? <ShortFormViewer id={film.id} title={film.title} channelSlug={film.channelSlug} channelName={film.channelName} poster={film.artworkPath ?? undefined} playbackEndpoint={film.playbackEndpoint} captionsEndpoint={film.captionsEndpoint} catalogueEndpoint={film.catalogueEndpoint} channelPath={film.channelPath} /> : <section className="frameStage" aria-label={`Watch ${film.title}`}>
        <img src="/branding/frame-play.svg" alt="" />
        <p>Published film · 16:9</p>
        <CourseVideo title={film.title} poster={film.artworkPath ?? undefined} endpoint={film.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`} captionsEndpoint={film.captionsEndpoint} />
      </section>}
      <div className="frameGroup">
        <p className="frameKicker">THIS FILM</p>
        <Link className="frameRow" href={channelHref}><i aria-hidden="true" />{film.channelName} official channel</Link>
        {film.captionsEndpoint ? <div className="frameRow"><i aria-hidden="true" /><span>Captions are published with this film</span></div> : null}
      </div>
      <p className="frameDisclosure">{film.disclosure}</p>
      <nav className="frameRows" aria-label="More films">
        <Link className="frameRow" href={channelHref}><i aria-hidden="true" />More from {film.channelName}</Link>
        <Link className="frameRow" href="/watch"><i aria-hidden="true" />Browse films</Link>
      </nav>
    </main>
  </FilmFrame>;
}
