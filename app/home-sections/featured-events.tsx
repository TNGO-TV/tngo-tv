import { FEATURED_EVENT_LINK_LABEL, featuredEventDates, featuredEventPlace, type FeaturedEvent } from '../../lib/domain/featured-events';
import { SHOTBONUS_SPONSOR } from '../../lib/domain/home-news';
import { SponsorLockup } from './sponsor-lockup';

/** Featured Events strip, sponsored by ShotBonus.com: text-only cards, three across (stacked on phone). */
export function FeaturedEvents({ events }: { events: readonly FeaturedEvent[] }) {
  if (!events.length) return null;
  return <section className="homeFeaturedEvents" id="featured-events" aria-labelledby="home-featured-events-title">
    <div className="homeNewsCategoryHead isSponsored">
      <h2 id="home-featured-events-title">Featured Events</h2>
      <SponsorLockup sponsor={SHOTBONUS_SPONSOR} />
    </div>
    <ul className="homeEventCards">
      {events.map(event => <li key={event.id} className="homeEventCard">
        <time className="homeEventDate" dateTime={event.startDate}>{featuredEventDates(event)}</time>
        <h3 className="homeEventName">{event.name}</h3>
        <p className="homeEventPlace">{featuredEventPlace(event)}</p>
        <a className="homeEventLink" href={event.href} target="_blank" rel="noopener" aria-label={`${FEATURED_EVENT_LINK_LABEL}: ${event.name}`}>
          {FEATURED_EVENT_LINK_LABEL} <span aria-hidden="true">→</span>
        </a>
      </li>)}
    </ul>
  </section>;
}
