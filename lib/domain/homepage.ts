export type HomeImage = {
  src: string;
  alt: string;
  credit: string;
  creditUrl: string;
  license: string;
  licenseUrl: string;
};
export type HomeAction = { label: string; href: string };
export type HomeItem = {
  id: string;
  title: string;
  label: string;
  text: string;
  href: string;
  date: string;
  endDate: string;
  source: string;
  location: string;
  status: "scheduled" | "live" | "replay" | "cancelled";
  coverage: "external" | "tngo";
  liveUntil: string;
  image: HomeImage;
};
export type HomeSection = {
  id: string;
  enabled: boolean;
  label: string;
  title: string;
  text: string;
  detail: string;
  image: HomeImage;
  actions: HomeAction[];
  items: HomeItem[];
  video: string;
  captions: string;
};
export type HomepageContent = { schemaVersion: 1; sections: HomeSection[] };
export const sectionNames: Record<string, string> = {
  hero: "Card wheel",
  brands: "Brands",
  academy: "Academy",
  creators: "Creators",
  events: "Events",
  news: "News",
};
/** Section ids from editions before Home v3.1; dropped when an older saved edition is read. */
export const legacySectionIds: readonly string[] = Object.freeze([
  "explore",
  "watch",
  "shooting-sports",
  "coming-up",
  "charter",
  "footer",
]);
export const emptyImage: HomeImage = {
  src: "",
  alt: "",
  credit: "",
  creditUrl: "",
  license: "",
  licenseUrl: "",
};
export const newItem = (values: Partial<HomeItem> = {}): HomeItem => ({
  id: values.id ?? crypto.randomUUID(),
  title: "New story",
  label: "",
  text: "",
  href: "",
  date: "",
  endDate: "",
  source: "",
  location: "",
  status: "scheduled",
  coverage: "external",
  liveUntil: "",
  image: { ...emptyImage },
  ...values,
});
const image = (
  src: string,
  alt: string,
  credit = "",
  creditUrl = "",
  license = "",
  licenseUrl = "",
): HomeImage => ({ src, alt, credit, creditUrl, license, licenseUrl });
const section = (id: string, values: Partial<HomeSection>): HomeSection => ({
  id,
  enabled: true,
  label: "",
  title: "",
  text: "",
  detail: "",
  image: { ...emptyImage },
  actions: [],
  items: [],
  video: "",
  captions: "",
  ...values,
});
// Home v3.1 edition: the media for the card wheel and the four Features blocks, and News on or off.
// Names, buttons, rows, Featured Events and the footer are fixed by the brief and drawn by HomepageView.
export const defaultHomepage: HomepageContent = {
  schemaVersion: 1,
  sections: [
    section("hero", { title: "Card wheel" }),
    section("brands", {
      title: "Brands",
      image: image("/brands/pof/media/pof-compact-rifle-sunset.webp", "POF USA rifle at sunset"),
    }),
    section("academy", { title: "Academy" }),
    section("creators", { title: "Creators" }),
    section("events", { title: "Events" }),
    section("news", { title: "News" }),
  ],
};

export function displayDate(date: string) {
  return date
    ? new Date(date + "T12:00:00Z").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "Date to be announced";
}
export function eventState(item: HomeItem, now = Date.now()): string {
  if (item.status === "cancelled") return "Cancelled";
  if (item.status === "replay") return item.coverage === "tngo" ? "Watch replay" : "Event recap";
  if (
    item.status === "live" &&
    item.coverage === "tngo" &&
    item.href &&
    Date.parse(item.liveUntil) > now &&
    item.date <= new Date(now).toISOString().slice(0, 10)
  )
    return "Live now";
  if (item.status === "live" && Date.parse(item.liveUntil) <= now) return "Broadcast ended";
  if (
    (item.endDate || item.date) &&
    (item.endDate || item.date) < new Date(now).toISOString().slice(0, 10)
  )
    return "Past event";
  return item.coverage === "tngo" ? "Scheduled broadcast" : "Event listing";
}
