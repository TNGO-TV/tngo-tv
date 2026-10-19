import type { Metadata } from "next";
import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { getPublicShortFormPage, listPublicWatchFilms, type PublicWatchFilm } from "../../lib/server/public-watch-film";
import { FilmPlayer } from "./film-player";
import { Bars, BrandBlock, Chips, Rail, Section, groupByBrand } from "./watch-ui";
import { WatchShell } from "./watch-shell";
import "./watch.css";

export const metadata: Metadata = {
  title: "Watch Films | TNGO TV",
  description: "Watch official brand films and explore published channels on TNGO TV.",
  alternates: { canonical: "/watch" },
};

export const dynamic = "force-dynamic";

type Feature = { title: string; channelSlug: string; endpoint?: string; src?: string; captions?: string };

/** The Hardy Rifles Carbon Hunter clip, used only when no published 16:9 film is listed. */
const fallbackFeature: Feature = { title: "Carbon Hunter", channelSlug: "hardy-rifles", src: "/hardy/carbon-hunter.mp4", captions: "/hardy/carbon-hunter.vtt" };

const featureFrom = (film: PublicWatchFilm): Feature => ({
  title: film.title, channelSlug: film.channelSlug, captions: film.captionsEndpoint,
  endpoint: film.playbackEndpoint ?? `/api/v1/official-channel-media/${encodeURIComponent(film.id)}/playback`,
});

async function settle<T>(work: () => Promise<T>, fallback: T): Promise<{ value: T; failed: boolean }> {
  try { return { value: await work(), failed: false }; } catch { return { value: fallback, failed: true }; }
}

export default async function WatchPage({ searchParams }: { searchParams: Promise<{ channel?: string; tv?: string }> }) {
  const { channel, tv } = await searchParams;
  const catalogue = await settle(() => getVerifiedFoundingBrandChannels(), []);
  const chips = catalogue.value.map(item => ({ slug: item.slug, name: item.name }));
  const slug = chips.find(item => item.slug === channel)?.slug ?? null;
  const [films, stories] = await Promise.all([
    settle(() => listPublicWatchFilms({ channelSlug: slug }), [] as PublicWatchFilm[]),
    settle(async () => (await getPublicShortFormPage(slug, null)).items, [] as PublicWatchFilm[]),
  ]);
  const feature = films.value[0] ? featureFrom(films.value[0]) : !slug || slug === fallbackFeature.channelSlug ? fallbackFeature : null;
  const groups = groupByBrand(chips, films.value, stories.value, feature?.channelSlug);
  const [lead, ...rest] = groups;
  const retry = catalogue.failed || films.failed ? <p className="wxRetry"><Link href={slug ? `/watch?channel=${encodeURIComponent(slug)}` : "/watch"} data-tv-focus="">Retry</Link></p> : null;
  // Brief order: hero, lead-brand preview, chips, the lead brand's Films and Stories, then one block per other brand.
  // Every block and row holds a single brand (brands never mix).
  return <WatchShell tv={tv === "1"}>
    <AgeGateBoundary />
    <main className="wxMain">
      <h1 className="srOnly">{feature?.title ?? "Watch"}</h1>
      {feature ? <FilmPlayer className="wxHero" title={feature.title} endpoint={feature.endpoint} src={feature.src} captionsEndpoint={feature.captions}
        overlay={<span className="wxHeroBlock"><span className="wxMark wxMark-hero" aria-hidden="true" /><Bars lines={1} size="hero" /></span>} /> : null}
      {lead ? <BrandBlock group={{ ...lead, films: lead.films.slice(0, 1), stories: lead.stories.slice(0, 1) }} /> : null}
      <Chips chips={chips} selected={slug} />
      {retry}
      {lead && lead.films.length ? <Section heading="Films" more={`/watch?channel=${encodeURIComponent(lead.slug)}`}><Rail id="watch-films" films={lead.films} /></Section> : null}
      {lead && lead.stories.length ? <Section heading="Stories" more={`/watch/short-form?channel=${encodeURIComponent(lead.slug)}`}><Rail id="watch-stories" films={[]} stories={lead.stories} /></Section> : null}
      {rest.map(group => <BrandBlock key={group.slug} group={group} />)}
    </main>
  </WatchShell>;
}
