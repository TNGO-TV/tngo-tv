import { safeJsonLd } from "./safe-json-ld";
/**
 * schema.org VideoObject for public film pages. Search engines read the page's title, description,
 * poster and dates, which every visitor's page carries in its HTML under the 18+ notice. The video
 * itself is never exposed: there is no contentUrl, and playback stays behind signed, short-lived
 * tokens issued only to viewers the free or member rules allow.
 */
export const CANONICAL_ORIGIN = "https://tngo.tv";

export type StructuredFilm = {
  id: string;
  title: string;
  description?: string;
  channelName: string;
  channelPath?: string;
  channelSlug: string;
  thumbnailPath?: string;
  publishedAt?: string;
  durationMs?: number;
};

/** ISO 8601 duration, e.g. PT1H2M3S. */
export function isoDuration(ms: number) {
  const total = Math.round(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `PT${hours ? `${hours}H` : ""}${minutes ? `${minutes}M` : ""}${seconds || !(hours || minutes) ? `${seconds}S` : ""}`;
}

/** An upload date with its time zone, as Google requires; database times without one are UTC. */
export function uploadDate(value: string | undefined) {
  if (!value) return null;
  const normal = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`;
  const time = Date.parse(normal);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

/**
 * The VideoObject, or null when a required property (poster or upload date) is missing: an
 * incomplete VideoObject is reported as an error rather than ignored.
 */
export function videoObjectJsonLd(film: StructuredFilm) {
  const uploaded = uploadDate(film.publishedAt);
  if (!film.thumbnailPath || !uploaded || !film.title) return null;
  const pageUrl = `${CANONICAL_ORIGIN}/watch/films/${encodeURIComponent(film.id)}`;
  const channelUrl = `${CANONICAL_ORIGIN}${film.channelPath ?? `/brands/${encodeURIComponent(film.channelSlug)}`}`;
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: film.title.slice(0, 200),
    description: (film.description || `${film.title} from ${film.channelName} on TNGO TV.`).slice(
      0,
      2000,
    ),
    thumbnailUrl: [`${CANONICAL_ORIGIN}${film.thumbnailPath}`],
    uploadDate: uploaded,
    ...(film.durationMs && film.durationMs > 0 ? { duration: isoDuration(film.durationMs) } : {}),
    url: pageUrl,
    mainEntityOfPage: pageUrl,
    isFamilyFriendly: false,
    author: { "@type": "Organization", name: film.channelName, url: channelUrl },
    publisher: {
      "@type": "Organization",
      name: "TNGO TV",
      url: CANONICAL_ORIGIN,
      logo: { "@type": "ImageObject", url: `${CANONICAL_ORIGIN}/branding/tngo-white.png` },
    },
  };
}

/** The JSON-LD text, safe to place inside a script element. */
export function jsonLdText(data: unknown) {
  return safeJsonLd(data);
}
