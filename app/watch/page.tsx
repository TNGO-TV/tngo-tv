import type { Metadata } from "next";
import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { getPublicShortFormPage, listPublicWatchFilms, type PublicWatchFilm } from "../../lib/server/public-watch-film";
import { FilmPlayer } from "./film-player";
import { BrandChips, BrandRows, ChannelIndex, groupByBrand } from "./watch-rows";
import { WatchShell } from "./watch-shell";
import "./frame.css";
import "./watch.css";

export const metadata: Metadata = {
  title: "Watch Films | TNGO TV",
  description: "Watch official brand films and explore published channels on TNGO TV.",
  alternates: { canonical: "/watch" },
};

export const dynamic = "force-dynamic";

/** Media slots render as neutral placeholders for now (owner: overall design first), so no posters. */
type FeaturedFilm = { id?: string; title: string; channelName: string; channelSlug: string; endpoint?: string; src?: string; captions?: string };

/** The existing Hardy Rifles Carbon Hunter clip, used only when no published 16:9 film is listed. */
const fallbackFeature: FeaturedFilm = {
  title: "Carbon Hunter", channelName: "Hardy Rifles", channelSlug: "hardy-rifles",
  src: "/hardy/carbon-hunter.mp4", captions: "/hardy/carbon-hunter.vtt",
};

function featureFrom(film: PublicWatchFilm): FeaturedFilm {
  return {
    id: film.id, title: film.title, channelName: film.channelName, channelSlug: film.channelSlug,
    captions: film.captionsEndpoint,
    endpoint: film.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`,
  };
}

async function settle<T>(work: () => Promise<T>, fallback: T): Promise<{ value: T; failed: boolean }> {
  try { return { value: await work(), failed: false }; } catch { return { value: fallback, failed: true }; }
}

export default async function WatchPage({ searchParams }: { searchParams: Promise<{ channel?: string; tv?: string }> }) {
  const { channel, tv } = await searchParams;
  const catalogue = await settle(() => getVerifiedFoundingBrandChannels(), []);
  const channels = catalogue.value;
  const selected = channels.find(item => item.slug === channel) ?? null;
  const slug = selected?.slug ?? null;
  const [films, stories] = await Promise.all([
    settle(() => listPublicWatchFilms({ channelSlug: slug }), [] as PublicWatchFilm[]),
    settle(async () => (await getPublicShortFormPage(slug, null)).items, [] as PublicWatchFilm[]),
  ]);
  const featured = films.value[0] ? featureFrom(films.value[0])
    : !slug || slug === fallbackFeature.channelSlug ? fallbackFeature : null;
  const retryHref = slug ? `/watch?channel=${encodeURIComponent(slug)}` : "/watch";
  return <WatchShell tv={tv === "1"}>
    <AgeGateBoundary />
    <main className="watchMain">
      {featured ? <section className="watchFeature" aria-labelledby="watch-feature-title">
        <FilmPlayer className="filmPlayerHero" title={featured.title} endpoint={featured.endpoint} src={featured.src} captionsEndpoint={featured.captions}
          overlay={<div className="watchFeatureCopy">
            <p className="watchKicker">{featured.channelName}</p>
            <h1 id="watch-feature-title">{featured.title}</h1>
          </div>} />
      </section> : <h1 className="watchHeading">{selected?.name ?? "Watch"}</h1>}
      <BrandChips chips={channels.map(item => ({ slug: item.slug, name: item.name }))} selected={slug} />
      {catalogue.failed || films.failed ? <p className="watchRetry"><Link href={retryHref} data-tv-focus="">Retry</Link></p> : null}
      {!slug ? <ChannelIndex channels={channels.map(item => ({ slug: item.slug, name: item.name }))} /> : null}
      {groupByBrand(channels, films.value, stories.value, featured?.channelSlug).map(group => <BrandRows key={group.slug} group={group} showHeading={!slug} />)}
    </main>
  </WatchShell>;
}
