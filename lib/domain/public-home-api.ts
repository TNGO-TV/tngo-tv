import { eventHasImage, validDate } from "./calendar";
import type { ScheduledCalendarEvent } from "./calendar-schedule";
import {
  localOrHttps,
  publicTitle,
  visibleHomeMedia,
  type HomeMediaRecord,
} from "./home-editorial";

export type PublicHomeMedia = Omit<HomeMediaRecord, "published">;
export function publicHomeMedia(records: readonly HomeMediaRecord[]): PublicHomeMedia[] {
  return visibleHomeMedia(records).map((record) => ({
    slot: record.slot,
    muxPlaybackId: null,
    ...(record.playbackEndpoint ? { playbackEndpoint: record.playbackEndpoint } : {}),
    image: record.image && localOrHttps(record.image) ? record.image : null,
    width: record.width,
    height: record.height,
    title: record.title,
    alt: record.alt,
    href: record.href,
  }));
}
export type PublicCalendarEvent = {
  id: string;
  date: string;
  name: string;
  discipline: string;
  location: string;
  image: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  link: string;
  /** The organizer or series that runs the event. */
  organizer: string;
  organizerLogo: string | null;
  /** The organizer's own wording for the dates, such as "Jan 8–10, 2027". */
  dates: string;
  /** The organizer's own status or level, such as "Tier 2 Regional". */
  level: string;
};
export function publicCalendarEvent(event: ScheduledCalendarEvent): PublicCalendarEvent | null {
  if (event.published !== 1 || !publicTitle(event.name) || !validDate(event.date)) return null;
  const image = eventHasImage(event);
  return {
    id: event.id,
    date: event.date,
    name: event.name,
    discipline: event.discipline,
    location: event.location,
    image: image ? event.image : null,
    imageWidth: image ? event.imageWidth : null,
    imageHeight: image ? event.imageHeight : null,
    link: event.link && localOrHttps(event.link) ? event.link : "",
    organizer: event.organizerName ?? "",
    organizerLogo:
      event.organizerLogo && localOrHttps(event.organizerLogo) ? event.organizerLogo : null,
    dates: event.dates ?? "",
    level: event.level ?? "",
  };
}
