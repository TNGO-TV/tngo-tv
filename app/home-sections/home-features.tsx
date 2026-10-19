'use client';
import type { HomeSection } from '../../lib/domain/homepage';
import { HOME_BRANDS } from '../../lib/domain/home-media';
import { PlayIcon, usePrefersReducedMotion } from './card-wheel';

/** Features (Home v3.1): full-bleed 16:9 blocks with the section name and a one-word button. */
export const HOME_FEATURES = Object.freeze([
  { id: 'brands', title: 'Brands', action: { label: 'Watch', href: '/brands' } },
  { id: 'academy', title: 'Academy', action: { label: 'Watch', href: '/academy' } },
  { id: 'creators', title: 'Creators', action: { label: 'Watch', href: '/creators' } },
  { id: 'events', title: 'Events', action: { label: 'Watch', href: '/events' } },
] as const);

/** The edition's media for a block: a muted loop video, an image, or an empty 16:9 panel. */
function FeatureMedia({ section, reduced }: { section?: HomeSection; reduced: boolean }) {
  if (section?.enabled && section.video) return <video className="homeFeatureMedia" src={section.video} poster={section.image.src || undefined} muted loop playsInline autoPlay={!reduced} preload="metadata" aria-hidden="true" />;
  if (section?.enabled && section.image.src) return <img className="homeFeatureMedia" src={section.image.src} alt="" loading="lazy" decoding="async" />;
  return <span className="homeFeatureMedia isEmpty" aria-hidden="true" />;
}

export function HomeFeatures({ sections }: { sections: HomeSection[] }) {
  const reduced = usePrefersReducedMotion();
  return <section className="homeFeatures" id="features" aria-labelledby="home-features-title">
    <h2 id="home-features-title" className="homeRowTitle">Features</h2>
    {HOME_FEATURES.map(feature => <article key={feature.id} className={`homeFeature homeFeature-${feature.id}`} id={`feature-${feature.id}`} aria-labelledby={`feature-${feature.id}-title`}>
      <FeatureMedia section={sections.find(section => section.id === feature.id)} reduced={reduced} />
      <span className="homeFeatureShade" aria-hidden="true" />
      <div className="homeFeatureBody">
        <span className="homeAccentRule" aria-hidden="true" />
        <h3 id={`feature-${feature.id}-title`}>{feature.title}</h3>
        <a className="homeButton" href={feature.action.href}><PlayIcon />{feature.action.label}</a>
        {feature.id === 'brands' && <ul className="homeBrandCards">
          {HOME_BRANDS.map(brand => <li key={brand.id}><a href={brand.href}>
            <span className="homeBrandCardMedia">
              <img className="homeBrandCardImage" src={brand.cardImage} alt="" loading="lazy" decoding="async" />
              <span className="homeBrandCardShade" aria-hidden="true" />
              <img className={`homeBrandLogo homeBrandLogo-${brand.id}`} src={brand.logo} alt="" loading="lazy" />
            </span>
            <span className="homeBrandCardName">{brand.name}</span>
          </a></li>)}
        </ul>}
      </div>
    </article>)}
  </section>;
}
