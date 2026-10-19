'use client';
import type { HomeSection } from '../../lib/domain/homepage';
import { homeBrand } from '../../lib/domain/home-media';
import { SHOTBONUS_SPONSOR } from '../../lib/domain/home-news';
import { PlayIcon, usePrefersReducedMotion } from './card-wheel';
import { SponsorLockup } from './sponsor-lockup';

/** Features: full-bleed channel intros, in this order. Events is the Featured Events strip, sponsored by ShotBonus.com. */
const FEATURE_SPONSORS: Partial<Record<string, typeof SHOTBONUS_SPONSOR>> = { events: SHOTBONUS_SPONSOR };

export const FEATURE_ORDER = ['brands', 'academy', 'creators', 'events'] as const;

function FeatureMedia({ section, reduced }: { section: HomeSection; reduced: boolean }) {
  if (section.video) return <video className="homeFeatureMedia" src={section.video} poster={section.image.src || undefined} muted loop playsInline autoPlay={!reduced} preload="metadata" aria-hidden="true" />;
  if (section.image.src) return <img className="homeFeatureMedia" src={section.image.src} alt="" loading="lazy" decoding="async" />;
  return <span className="homeFeatureMedia isEmpty" aria-hidden="true" />;
}

function FeatureButton({ section }: { section: HomeSection }) {
  const action = section.actions[0];
  if (!action?.label || !action.href) return null;
  const label = action.label.replace(/\s*[↗→]\s*$/, '');
  return <a className="homeButton" href={action.href}>{/^watch$/i.test(label) && <PlayIcon />}{label}</a>;
}

export function HomeFeatures({ sections }: { sections: HomeSection[] }) {
  const reduced = usePrefersReducedMotion();
  const blocks = FEATURE_ORDER.map(id => sections.find(section => section.id === id && section.enabled)).filter((section): section is HomeSection => Boolean(section));
  if (!blocks.length) return null;
  return <section className="homeFeatures" id="features" aria-labelledby="home-features-title">
    <h2 id="home-features-title" className="homeRowTitle">Features</h2>
    {blocks.map(section => <article key={section.id} className={`homeFeature homeFeature-${section.id}`} id={`feature-${section.id}`} aria-labelledby={`feature-${section.id}-title`}>
      <FeatureMedia section={section} reduced={reduced} />
      <span className="homeFeatureShade" aria-hidden="true" />
      <div className="homeFeatureBody">
        <span className="homeAccentRule" aria-hidden="true" />
        <h3 id={`feature-${section.id}-title`}>{section.title.replace(/\s*\n\s*/g, ' ')}</h3>
        {FEATURE_SPONSORS[section.id] && <div className="homeFeatureSponsor"><SponsorLockup sponsor={FEATURE_SPONSORS[section.id]} layout="stacked" /></div>}
        <FeatureButton section={section} />
        {section.id === 'brands' && section.items.length > 0 && <ul className="homeBrandCards">
          {section.items.map(item => {
            const brand = homeBrand(item.id);
            const href = item.href || brand?.href;
            const card = <>
              <span className="homeBrandCardMedia">
                {brand?.cardImage && <img className="homeBrandCardImage" src={brand.cardImage} alt="" loading="lazy" decoding="async" />}
                <span className="homeBrandCardShade" aria-hidden="true" />
                {item.image.src && <img className={`homeBrandLogo homeBrandLogo-${item.id}`} src={item.image.src} alt="" loading="lazy" />}
              </span>
              <span className="homeBrandCardName">{item.title}</span>
            </>;
            return <li key={item.id}>{href ? <a href={href}>{card}</a> : <div>{card}</div>}</li>;
          })}
        </ul>}
      </div>
    </article>)}
  </section>;
}
