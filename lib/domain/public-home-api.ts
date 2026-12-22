import { eventHasImage, validDate } from "./calendar";
import type { ScheduledCalendarEvent } from "./calendar-schedule";
import {
  localOrHttps,
  publicTitle,
  visibleHomeMedia,
  type HomeMediaRecord,
} from "./home-editorial";

export type PublicHomeMedia = Omit<HomeMediaRecord, "published"> & { video?: string };
/** A still from each trailer, so phones show a picture before the video plays. */
const VIDEO_POSTERS: Record<string, string> = {
  "/broadcast-media/tngo-prs-teaser-berger-v5-16x9-1080p.mp4":
    "/homepage/live-broadcast-trailer-poster.webp",
};
const isVideo = (value: string) => /\.(?:mp4|webm|m4v)(?:\?.*)?$/i.test(value);
/** The media record keeps one address. When that is a video, phones need it apart from the picture. */
function pictureAndVideo(value: string | null): { image: string | null; video?: string } {
  if (!value || !localOrHttps(value)) return { image: null };
  return isVideo(value) ? { image: VIDEO_POSTERS[value] ?? null, video: value } : { image: value };
}
export function publicHomeMedia(records: readonly HomeMediaRecord[]): PublicHomeMedia[] {
  return visibleHomeMedia(records).map((record) => ({
    slot: record.slot,
    muxPlaybackId: null,
    ...(record.playbackEndpoint ? { playbackEndpoint: record.playbackEndpoint } : {}),
    ...pictureAndVideo(record.image),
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
