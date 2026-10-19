'use client';
import type { HomepageContent, HomeSection } from '../lib/domain/homepage';
import { emptyHomeNewsFeed, type HomeNewsFeed } from '../lib/domain/home-news';
import { HOME_ROW_SLOTS, brandTiles, type HomeTile } from '../lib/domain/home-media';
import { CardWheel } from './home-sections/card-wheel';
import { MediaRow } from './home-sections/media-rows';
import { HomeFeatures } from './home-sections/home-features';
import { HomeNewsSection } from './home-sections/home-news-section';
import { FeaturedEvents } from './home-sections/featured-events';
import { upcomingFeaturedEvents, type FeaturedEvent } from '../lib/domain/featured-events';
import { useHomeCatalog } from './home-sections/use-home-catalog';
import { HomepagePartnerSlot } from './homepage-partner-slot';
import { SiteHeader } from './site-header';
import { TngoAgeGate, useTngoAgeGate } from './age-gate';
import './home-frame.css';
import './home-sections/home-v3.css';

function titleCase(value: string) {
  return value.split(/\s+/).filter(Boolean).map(word => word === word.toUpperCase() && word.length > 1 ? word.charAt(0) + word.slice(1).toLowerCase() : word).join(' ');
}

/** The edition's featured film (Carbon Hunter, portrait) leads the Stories row. */
function featuredStory(section: HomeSection | undefined): HomeTile[] {
  if (!section?.enabled || !section.image.src) return [];
  const title = section.detail || section.title.replace(/^Watch\s+/i, '').replace(/\.$/, '');
  return [{ id: `home-${section.id}`, kind: 'story', title, brand: titleCase(section.label), image: section.image.src, alt: section.image.alt, href: '/watch' }];
}

export function HomepageView({ content, news, events, preview = false }: { content: HomepageContent; news?: HomeNewsFeed; events?: readonly FeaturedEvent[]; preview?: boolean }) {
  const enabled = (id: string) => content.sections.find(section => section.id === id && section.enabled);
  const { accepted, accept } = useTngoAgeGate();
  const catalog = useHomeCatalog(!preview);
  const films = catalog.films;
  const stories = [...featuredStory(enabled('watch')), ...catalog.stories];
  const flares: HomeTile[] = [];
  const tabs = [
    { id: 'films', label: 'Films', tiles: films },
    { id: 'stories', label: 'Stories', tiles: stories },
    { id: 'flares', label: 'Flares', tiles: flares },
    { id: 'brands', label: 'Brands', tiles: brandTiles() },
  ];
  const initialTab = films.length >= 3 ? 'films' : 'brands';
  const newsSection = enabled('news');
  const footer = enabled('footer');
  const privacy = footer?.actions.find(action => /privacy/i.test(action.label)) ?? { label: 'Privacy', href: '/legal/privacy' };

  return <main className="homeV3" id="top">
    {!preview && <TngoAgeGate accepted={accepted} onAccept={accept} />}
    <SiteHeader home eventsAvailable={false} />
    <h1 className="homeVisuallyHidden">TNGO TV</h1>
    {enabled('hero') && <CardWheel key={`${initialTab}-${films.length}-${stories.length}`} tabs={tabs} initialTab={initialTab} autoplay={!preview} />}
    <MediaRow id="films" title="Films" kind="film" tiles={films} slots={HOME_ROW_SLOTS.film} />
    <MediaRow id="stories" title="Stories" kind="story" tiles={stories} slots={HOME_ROW_SLOTS.story} />
    <HomepagePartnerSlot slot="home_after_origin" enabled={accepted && !preview} />
    <HomeFeatures sections={content.sections} />
    <div className="partnerPlacementPair"><HomepagePartnerSlot slot="home_after_hunting" enabled={accepted && !preview} /><HomepagePartnerSlot slot="home_before_events" enabled={accepted && !preview} /></div>
    <FeaturedEvents events={events ?? upcomingFeaturedEvents()} />
    {newsSection && <HomeNewsSection feed={news ?? emptyHomeNewsFeed()} title={newsSection.title.replace(/\s*\n\s*/g, ' ') || 'News'} />}
    <MediaRow id="flares" title="Flares" kind="flare" tiles={flares} slots={HOME_ROW_SLOTS.flare} />
    <footer className="homeV3Footer">
      <a className="homeV3FooterBrand" href="#top" aria-label="TNGO TV home">
        <img className="homeV3FooterWordmark" src="/branding/tngo-white.png" alt="TNGO" width="1264" height="494" />
      </a>
      {footer?.detail && <p>{footer.detail}</p>}
      <a className="homeV3FooterLink" href={privacy.href}>{privacy.label}</a>
    </footer>
  </main>;
}
