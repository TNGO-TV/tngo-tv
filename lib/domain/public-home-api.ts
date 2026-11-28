import { eventHasImage, validDate, type CalendarEvent } from "./calendar";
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
    muxPlaybackId:
      record.muxPlaybackId && /^[a-zA-Z0-9]+$/.test(record.muxPlaybackId)
        ? record.muxPlaybackId
        : null,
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
};
export function publicCalendarEvent(event: CalendarEvent): PublicCalendarEvent | null {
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
  };
}
