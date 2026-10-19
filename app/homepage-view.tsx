'use client';
import Link from 'next/link';
import type { HomepageContent } from '../lib/domain/homepage';
import { emptyHomeNewsFeed, type HomeNewsFeed } from '../lib/domain/home-news';
import { HOME_ROW_SLOTS, brandTiles, type HomeTile } from '../lib/domain/home-media';
import { CardWheel } from './home-sections/card-wheel';
import { MediaRow } from './home-sections/media-rows';
import { HomeFeatures } from './home-sections/home-features';
import { HomeNewsSection } from './home-sections/home-news-section';
import { FeaturedEvents } from './home-sections/featured-events';
import { upcomingFeaturedEvents, type FeaturedEvent } from '../lib/domain/featured-events';
import { useHomeCatalog } from './home-sections/use-home-catalog';
import { SiteHeader } from './site-header';
import { TngoAgeGate, useTngoAgeGate } from './age-gate';
import './home-frame.css';
import './home-sections/home-v3.css';

export function HomepageView({ content, news, events, preview = false }: { content: HomepageContent; news?: HomeNewsFeed; events?: readonly FeaturedEvent[]; preview?: boolean }) {
  const { accepted, accept } = useTngoAgeGate();
  const catalog = useHomeCatalog(!preview);
  const films = catalog.films;
  const stories = catalog.stories;
  const flares: HomeTile[] = [];
  const tabs = [
    { id: 'films', label: 'Films', tiles: films },
    { id: 'stories', label: 'Stories', tiles: stories },
    { id: 'flares', label: 'Flares', tiles: flares },
    { id: 'brands', label: 'Brands', tiles: brandTiles() },
  ];
  const initialTab = films.length >= 3 ? 'films' : 'brands';
  const newsOn = content.sections.find(section => section.id === 'news')?.enabled !== false;

  // Home v3.1 order: header, card wheel, Films, Stories, Features, Featured Events, News, Flares, footer.
  return <main className="homeV3" id="top">
    {!preview && <TngoAgeGate accepted={accepted} onAccept={accept} />}
    <SiteHeader home eventsAvailable={false} />
    <h1 className="homeVisuallyHidden">TNGO TV</h1>
    <CardWheel key={`${initialTab}-${films.length}-${stories.length}`} tabs={tabs} initialTab={initialTab} autoplay={!preview} />
    <MediaRow id="films" title="Films" kind="film" tiles={films} slots={HOME_ROW_SLOTS.film} />
    <MediaRow id="stories" title="Stories" kind="story" tiles={stories} slots={HOME_ROW_SLOTS.story} />
    <HomeFeatures sections={content.sections} />
    <FeaturedEvents events={events ?? upcomingFeaturedEvents()} />
    {newsOn && <HomeNewsSection feed={news ?? emptyHomeNewsFeed()} />}
    <MediaRow id="flares" title="Flares" kind="flare" tiles={flares} slots={HOME_ROW_SLOTS.flare} />
    <footer className="homeV3Footer">
      <a className="homeV3FooterBrand" href="#top" aria-label="TNGO TV home">
        <img className="homeV3FooterWordmark" src="/branding/tngo-white.png" alt="TNGO" width="1264" height="494" />
      </a>
      <nav className="homeV3FooterLegal" aria-label="Legal">
        <Link className="homeV3FooterLink" href="/legal/terms">Terms</Link>
        <Link className="homeV3FooterLink" href="/legal/privacy">Privacy</Link>
      </nav>
      <p>© 2026 TNGO TV · 18+</p>
    </footer>
  </main>;
}
