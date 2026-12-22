import type { CalendarEvent } from "./calendar";
import { MASTER_CALENDAR_2027_EVENTS, type MasterCalendarEvent } from "./calendar-2027";

/** A calendar event with the organizer's own details, as the website's calendar shows them. */
export type ScheduledCalendarEvent = CalendarEvent & {
  dates?: string;
  level?: string;
  organizerLogo?: string;
};

export type CalendarFilter = { month?: string; upcoming?: boolean; limit?: number };

function scheduledEvent(event: MasterCalendarEvent): ScheduledCalendarEvent {
  return {
    id: event.id,
    date: event.isoDate,
    dates: event.dateDisplay,
    name: event.name,
    discipline: event.organization,
    level: event.status,
    location: event.venue,
    organizerName: event.organization,
    organizerUrl: event.organizerUrl,
    organizerLogo: event.logo,
    // Organizer logos are not 16:9 photographs, so they never fill the event picture.
    image: "",
    imageWidth: null,
    imageHeight: null,
    link: event.organizerUrl,
    published: 1,
    version: 1,
  };
}

/** The confirmed schedule the website's calendar shows, in the shape Studio events use. */
export const SCHEDULED_CALENDAR_EVENTS: readonly ScheduledCalendarEvent[] =
  MASTER_CALENDAR_2027_EVENTS.map(scheduledEvent);

/** Adds the confirmed schedule to published Studio events. A Studio event replaces a schedule entry with its ID. */
export function withSchedule(
  published: readonly CalendarEvent[],
  filter: CalendarFilter = {},
  schedule: readonly ScheduledCalendarEvent[] = SCHEDULED_CALENDAR_EVENTS,
  today = new Date().toISOString().slice(0, 10),
): ScheduledCalendarEvent[] {
  const ids = new Set(published.map((event) => event.id));
  const scheduled = schedule.filter(
    (event) =>
      !ids.has(event.id) &&
      (!filter.month || event.date.startsWith(`${filter.month}-`)) &&
      (!filter.upcoming || event.date >= today),
  );
  return [...published, ...scheduled]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, filter.limit ?? 100);
}
