import {
  legacySectionIds,
  sectionNames,
  type HomepageContent,
  type HomeSection,
  type HomeItem,
  type HomeImage,
} from "./homepage";
export class HomepageInputError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
function string(value: unknown, name: string, max = 1000) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  )
    throw new HomepageInputError(`${name} must be text, no longer than ${max} characters.`);
  return value.trim();
}
function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new HomepageInputError("Invalid content object.");
  return value as Record<string, unknown>;
}
export function homepageUrl(value: unknown, name: string, media = false) {
  const s = string(value, name, 1200);
  if (!s) return "";
  if (/[\\\s]/.test(s) || s.startsWith("//"))
    throw new HomepageInputError(`${name} must be a safe link.`);
  if (media) {
    if (
      !/^\/(?:hardy|brands|editorial)\/[a-zA-Z0-9/_().-]+\.(?:png|jpg|jpeg|webp|mp4|vtt)$/.test(
        s,
      ) &&
      s !== "/tngo-logo.png" &&
      s !== "/branding/tngo-icon.png" &&
      !/^\/api\/v1\/homepage\/assets\/asset_partner_[a-f0-9]{32}$/.test(s)
    )
      throw new HomepageInputError(
        `${name}: upload an image or use an existing public media path.`,
      );
    return s;
  }
  if (/^\/(?!\/)/.test(s) || /^#[a-z][a-z0-9-]*$/.test(s)) return s;
  if (/^mailto:[^?\s@]+@[^?\s@]+(?:\?[^\r\n]*)?$/.test(s)) return s;
  try {
    const u = new URL(s);
    if (u.protocol === "https:" && !u.username && !u.password) return s;
  } catch {}
  throw new HomepageInputError(`${name} must use HTTPS, an internal path or an email link.`);
}
function picture(value: unknown): HomeImage {
  const r = record(value),
    src = homepageUrl(r.src, "Image", true),
    alt = string(r.alt, "Image description", 400);
  if (src && !/\.(?:png|jpe?g|webp)$/.test(src) && !src.startsWith("/api/v1/homepage/assets/"))
    throw new HomepageInputError("Choose an image file.");
  if (src && !alt) throw new HomepageInputError("Every image needs a description.");
  return {
    src,
    alt,
    credit: string(r.credit, "Photo credit", 600),
    creditUrl: homepageUrl(r.creditUrl, "Credit link"),
    license: string(r.license, "License", 100),
    licenseUrl: homepageUrl(r.licenseUrl, "License link"),
  };
}
function date(value: unknown) {
  const s = string(value, "Date", 10);
  if (
    s &&
    (!/^\d{4}-\d{2}-\d{2}$/.test(s) ||
      !Number.isFinite(Date.parse(s + "T12:00:00Z")) ||
      new Date(s + "T12:00:00Z").toISOString().slice(0, 10) !== s)
  )
    throw new HomepageInputError("Use a valid calendar date.");
  return s;
}
function item(value: unknown, section: string): HomeItem {
  const r = record(value),
    id = string(r.id, "Item ID", 80);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new HomepageInputError("Invalid item ID.");
  const status = r.status,
    coverage = r.coverage;
  if (
    !["scheduled", "live", "replay", "cancelled"].includes(String(status)) ||
    !["external", "tngo"].includes(String(coverage))
  )
    throw new HomepageInputError("Choose a valid event status and coverage type.");
  const result: HomeItem = {
    id,
    title: string(r.title, "Headline", 180),
    label: string(r.label, "Label", 120),
    text: string(r.text, "Summary", 1200),
    href: homepageUrl(r.href, "Story or event link"),
    date: date(r.date),
    endDate: date(r.endDate),
    source: string(r.source, "Source", 160),
    location: string(r.location, "Location", 240),
    status: status as HomeItem["status"],
    coverage: coverage as HomeItem["coverage"],
    liveUntil: string(r.liveUntil, "Live-until time", 40),
    image: picture(r.image),
  };
  if (!result.title) throw new HomepageInputError("Give every item a title.");
  if (section === "news" && (!result.href || !result.source || !result.date))
    throw new HomepageInputError("News needs a publication date, source and story link.");
  if (section === "events") {
    if (!result.date || !result.href)
      throw new HomepageInputError("Events need a start date and destination link.");
    if (result.endDate && result.endDate < result.date)
      throw new HomepageInputError("An event cannot end before it starts.");
    if (
      status === "live" &&
      (coverage !== "tngo" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(result.liveUntil) ||
        !Number.isFinite(Date.parse(result.liveUntil)))
    )
      throw new HomepageInputError(
        "Live badges require a TNGO broadcast and an explicit UTC expiry.",
      );
  }
  return result;
}
export function validateHomepage(value: unknown): HomepageContent {
  const r = { ...record(value) };
  if (Array.isArray(r.sections))
    r.sections = r.sections.filter(
      (entry) =>
        !(
          entry &&
          typeof entry === "object" &&
          legacySectionIds.includes(String((entry as Record<string, unknown>).id))
        ),
    );
  if (
    r.schemaVersion !== 1 ||
    !Array.isArray(r.sections) ||
    r.sections.length !== Object.keys(sectionNames).length
  )
    throw new HomepageInputError("The homepage section list is incomplete.");
  const seen = new Set<string>();
  const sections = r.sections.map((entry): HomeSection => {
    const s = record(entry),
      id = string(s.id, "Section", 40);
    if (!Object.hasOwn(sectionNames, id) || seen.has(id))
      throw new HomepageInputError("Invalid or duplicate section.");
    seen.add(id);
    if (
      typeof s.enabled !== "boolean" ||
      !Array.isArray(s.actions) ||
      s.actions.length > 3 ||
      !Array.isArray(s.items) ||
      s.items.length > 12
    )
      throw new HomepageInputError("Invalid section settings or too many items.");
    if (s.video && !(typeof s.video === "string" && s.video.endsWith(".mp4")))
      throw new HomepageInputError("Choose an MP4 video.");
    if (s.captions && !(typeof s.captions === "string" && s.captions.endsWith(".vtt")))
      throw new HomepageInputError("Choose VTT captions.");
    const items = s.items.map((i) => item(i, id));
    if (new Set(items.map((i) => i.id)).size !== items.length)
      throw new HomepageInputError("Duplicate item IDs.");
    return {
      id,
      enabled: s.enabled,
      label: string(s.label, "Section label", 160),
      title: string(s.title, "Section heading", 200),
      text: string(s.text, "Section text", 1600),
      detail: string(s.detail, "Section detail", 1600),
      image: picture(s.image),
      video: homepageUrl(s.video, "Video", true),
      captions: homepageUrl(s.captions, "Captions", true),
      actions: s.actions.map((a) => {
        const v = record(a);
        return {
          label: string(v.label, "Button label", 100),
          href: homepageUrl(v.href, "Button link"),
        };
      }),
      items,
    };
  });
  return { schemaVersion: 1, sections };
}
export function homepageAssetIds(content: HomepageContent) {
  return [
    ...new Set(
      content.sections
        .flatMap((s) => [s.image, ...s.items.map((i) => i.image)])
        .map((i) => /^\/api\/v1\/homepage\/assets\/(asset_partner_[a-f0-9]{32})$/.exec(i.src)?.[1])
        .filter((id): id is string => !!id),
    ),
  ];
}
