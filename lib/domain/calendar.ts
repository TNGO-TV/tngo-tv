import { localOrHttps, publicTitle } from "./home-editorial";
export type CalendarEvent = {
  id: string;
  date: string;
  name: string;
  discipline: string;
  location: string;
  image: string;
  imageWidth: number | null;
  imageHeight: number | null;
  link: string;
  published: number;
  version: number;
};
export class CalendarInputError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function validDate(value: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export const eventHasImage = (event: CalendarEvent) =>
  Boolean(
    event.image &&
    localOrHttps(event.image) &&
    event.imageWidth &&
    event.imageHeight &&
    event.imageWidth > 0 &&
    event.imageHeight > 0 &&
    Math.abs(event.imageWidth / event.imageHeight - 16 / 9) < 0.002,
  );
export function validateCalendarEvent(
  input: unknown,
): Omit<CalendarEvent, "version"> & { expectedVersion: number } {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new CalendarInputError("Invalid event.");
  const p = input as Record<string, unknown>;
  const text = (key: string, max: number) => {
    if (typeof p[key] !== "string" || (p[key] as string).length > max)
      throw new CalendarInputError(`Invalid ${key}.`);
    return (p[key] as string).trim();
  };
  const id = text("id", 100),
    date = text("date", 10),
    name = text("name", 200),
    discipline = text("discipline", 160),
    location = text("location", 200),
    image = text("image", 2000),
    link = text("link", 2000);
  if (
    !/^[a-z0-9][a-z0-9-]{0,99}$/.test(id) ||
    !validDate(date) ||
    !publicTitle(name)
  )
    throw new CalendarInputError(
      "Enter an event ID, date and real event name.",
    );
  if ((image && !localOrHttps(image)) || (link && !localOrHttps(link)))
    throw new CalendarInputError("Use a site path or HTTPS URL.");
  if (
    typeof p.published !== "boolean" ||
    !Number.isSafeInteger(p.expectedVersion) ||
    Number(p.expectedVersion) < 0
  )
    throw new CalendarInputError("Reload the event before saving.");
  const imageWidth = image ? Number(p.imageWidth) : null,
    imageHeight = image ? Number(p.imageHeight) : null;
  const event = {
    id,
    date,
    name,
    discipline,
    location,
    image,
    imageWidth,
    imageHeight,
    link,
    published: p.published ? 1 : 0,
    expectedVersion: Number(p.expectedVersion),
  };
  if (
    image &&
    (!Number.isSafeInteger(imageWidth) ||
      !Number.isSafeInteger(imageHeight) ||
      !eventHasImage({ ...event, version: 1 }))
  )
    throw new CalendarInputError("The event image must be 16:9.");
  return event;
}
