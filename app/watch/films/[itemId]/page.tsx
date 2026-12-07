import { logError } from "../../../../lib/server/log";
import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublicWatchFilm, listPublicWatchFilms } from "../../../../lib/server/public-watch-film";
import { AgeGateBoundary } from "../../../age-gate";
import { FilmPlayer } from "../../film-player";
import { FilmActions } from "../../film-actions";
import { Rail, Section, filmTile } from "../../watch-ui";
import { FilmFrame } from "./film-frame";
import { StoryViewer } from "../../story-viewer";
import { listPublicCreatorWatchFilms } from "../../../../lib/server/public-creator-film";
import { WatchShell } from "../../watch-shell";
import { jsonLdText, videoObjectJsonLd } from "../../../../lib/domain/video-structured-data";
import "../../watch.css";

const readFilm = React.cache(getPublicWatchFilm);

export const dynamic = "force-dynamic";
type FilmPageProps = {
  params: Promise<{ itemId: string }>;
  searchParams?: Promise<{ tv?: string }>;
};

export async function generateMetadata({ params }: FilmPageProps): Promise<Metadata> {
  const { itemId } = await params;
  const film = await readFilm(itemId);
  if (!film) return {};
  const title = `${film.title} | ${film.channelName} | TNGO TV`;
  const description = film.description || undefined;
  const url = `https://tngo.tv/watch/films/${encodeURIComponent(film.id)}`;
  const images = film.artworkPath ? [`https://tngo.tv${film.artworkPath}`] : [];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: "website", images },
    twitter: {
      card: images.length ? "summary_large_image" : "summary",
      title,
      description,
      images,
    },
  };
}

/** More films from this film's own brand only; brands never mix. */
async function moreFilms(id: string, channelSlug: string, creator: boolean) {
  try {
    return (
      await (creator
        ? listPublicCreatorWatchFilms(channelSlug)
        : listPublicWatchFilms({ channelSlug }))
    ).filter((film) => film.id !== id && film.channelSlug === channelSlug);
  } catch (error) {
    const failure = error as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.watch.related", error);
    }

    return [];
  }
}

export default async function PublicFilmPage({ params, searchParams }: FilmPageProps) {
  const { itemId } = await params;
  const tv = (await searchParams)?.tv === "1";
  const film = await readFilm(itemId);
  if (!film) notFound();
  const frameEligible = !("frameEligible" in film && film.frameEligible === false);
  const channelHref = film.channelPath ?? `/brands/${encodeURIComponent(film.channelSlug)}`;
  const path = `/watch/films/${encodeURIComponent(film.id)}`;
  const endpoint =
    film.playbackEndpoint ??
    `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`;
  const more = film.shortForm
    ? []
    : await moreFilms(
        film.id,
        film.channelSlug,
        Boolean(film.channelPath?.startsWith("/creators/")),
      );
  // Search engines read the film's details from the page; the video stays behind playback rules.
  const structured = videoObjectJsonLd(film);
  const structuredData = structured ? (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: jsonLdText(structured) }}
    />
  ) : null;
  // The TV app keeps its focus-navigated shell; every browser gets the approved Player frame.
  if ((tv || film.shortForm) && frameEligible)
    return (
      <WatchShell tv={tv}>
        {structuredData}
        <AgeGateBoundary />
        {film.shortForm ? (
          <StoryViewer film={film} />
        ) : (
          <main className="wxMain wxFilm">
            <FilmPlayer
              className="wxPlayer publishedFilm"
              title={film.title}
              progressEndpoint={"/api/v1/watch/progress?film=" + encodeURIComponent(film.id)}
              captionsEndpoint={film.captionsEndpoint}
              endpoint={endpoint}
              poster={film.thumbnailPath}
              details={
                <div className="wxFilmIdentity">
                  <h1>{film.title}</h1>
                  <Link prefetch={false} href={channelHref} data-tv-focus="">
                    {film.channelName}
                  </Link>
                </div>
              }
            />
            <FilmActions key={film.id} title={film.title} path={path} filmId={film.id} />
            <Section
              heading="Films"
              more={`/watch?channel=${encodeURIComponent(film.channelSlug)}`}
            >
              <Rail films={more} kind="film" />
            </Section>
          </main>
        )}
      </WatchShell>
    );
  return (
    <>
      {structuredData}
      <AgeGateBoundary />
      <FilmFrame
        key={film.id}
        film={{
          frameEligible,
          id: film.id,
          title: film.title,
          channelName: film.channelName,
          channelHref,
          endpoint,
          captionsEndpoint: film.captionsEndpoint,
          poster: film.thumbnailPath,
          moreHref: `/watch?channel=${encodeURIComponent(film.channelSlug)}`,
        }}
        more={more
          .map(filmTile)
          .filter((item): item is NonNullable<ReturnType<typeof filmTile>> => item !== null)}
      />
    </>
  );
}
