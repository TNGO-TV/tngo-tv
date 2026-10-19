// Featured Events strip on the homepage, sponsored by ShotBonus.com.
// The three featured events published on shotbonus.com (checked 19 Oct 2026). A small typed list: no database table.

export type FeaturedEvent = {
  id: string;
  name: string;
  /** ISO dates (YYYY-MM-DD), inclusive. */
  startDate: string;
  endDate: string;
  discipline: string;
  location: string;
  venue?: string;
  /** The event's page on shotbonus.com. */
  href: string;
};

/** Link text on every card; pending the owner's choice. */
export const FEATURED_EVENT_LINK_LABEL = 'View conditions';

export const FEATURED_EVENTS: readonly FeaturedEvent[] = Object.freeze([
  { id: 'thunder-in-the-osage-nationals', name: 'Thunder in the Osage Nationals', startDate: '2026-10-21', endDate: '2026-10-25', discipline: 'ELR', location: 'Osage County, OK', href: 'https://shotbonus.com/events/thunder-in-the-osage-nationals' },
  { id: '2026-prs-pro-series-finale-presented-by-hornady', name: '2026 PRS Pro Series Finale presented by Hornady', startDate: '2026-11-07', endDate: '2026-11-08', discipline: 'PRS', location: 'Little Rock, AR', venue: 'Twisted Barrel Precision', href: 'https://shotbonus.com/events/2026-prs-pro-series-finale-presented-by-hornady' },
  { id: '2026-ttg-national-championship', name: '2026 TTG National Championship', startDate: '2026-11-13', endDate: '2026-11-15', discipline: 'The Tactical Games', location: 'Burnet, TX', venue: 'Reveille Peak Ranch', href: 'https://shotbonus.com/events/2026-ttg-national-championship' },
].map(event => Object.freeze(event)));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const parts = (date: string) => { const [year, month, day] = date.split('-').map(Number); return { year, month: MONTHS[month - 1], day }; };

/** "Oct 21–25, 2026", "Oct 30 – Nov 2, 2026", "Dec 30, 2026 – Jan 2, 2027". */
export function featuredEventDates({ startDate, endDate }: Pick<FeaturedEvent, 'startDate' | 'endDate'>) {
  const a = parts(startDate), b = parts(endDate);
  if (startDate === endDate) return `${a.month} ${a.day}, ${a.year}`;
  if (a.year !== b.year) return `${a.month} ${a.day}, ${a.year} – ${b.month} ${b.day}, ${b.year}`;
  if (a.month !== b.month) return `${a.month} ${a.day} – ${b.month} ${b.day}, ${b.year}`;
  return `${a.month} ${a.day}–${b.day}, ${b.year}`;
}

/** "PRS · Little Rock, AR — Twisted Barrel Precision". */
export function featuredEventPlace(event: FeaturedEvent) {
  return `${event.discipline} · ${event.location}${event.venue ? ` — ${event.venue}` : ''}`;
}

/** An event drops off once its end date is over everywhere in the US (end of day, UTC−10). */
export function featuredEventEnded(event: Pick<FeaturedEvent, 'endDate'>, now = Date.now()) {
  return now > Date.parse(`${event.endDate}T23:59:59.999-10:00`);
}

export function upcomingFeaturedEvents(now = Date.now(), events: readonly FeaturedEvent[] = FEATURED_EVENTS) {
  return events.filter(event => !featuredEventEnded(event, now)).sort((a, b) => a.startDate.localeCompare(b.startDate));
}
