/**
 * TNGO's free, ad-supported, watch-only tier (owner decision, 6-7 Dec 2026).
 *
 * A free viewer is anyone past the 18+ gate without an active paid membership. They may browse
 * the public pages and the Watch feed, watch a few full videos a day, and always watch trailers,
 * teasers and free Academy lessons. Everything social stays with members. These rules are pure so
 * the Worker, the playback routes and their tests read one definition.
 */

/** What a free viewer may use. Each surface checks its own rule; nothing here grants a write. */
export const FREE_TIER_RULES = {
  publicPages: true,
  watchFeed: true,
  fullVideosMetered: true,
  trailersAndTeasers: true,
  academyFreeLessons: true,
  /** Social is closed to free viewers completely. */
  social: false,
  /** The video chat panel opens, but shows only a join message: no member messages, no posting. */
  videoChat: "join_prompt",
  reactions: false,
  comments: false,
  flares: false,
  stories: false,
  paidCourses: false,
  premieres: false,
  liveReplays: false,
  /** Free playback is capped; members get full quality. */
  maxResolution: "720p",
  /** One pre-roll before a free full video; members never see ads. */
  prerolls: 1,
} as const;

/** A trailer or teaser is a short film its channel marked as free for everyone. */
export const FREE_PREVIEW_MAX_MS = 3 * 60 * 1000;

export const FREE_REFUSALS = [
  "FREE_DAILY_LIMIT",
  "FREE_REGION_UNAVAILABLE",
  "FREE_NETWORK_UNAVAILABLE",
  "FREE_CHECK_REQUIRED",
  "MEMBERS_ONLY",
] as const;
export type FreeRefusal = (typeof FREE_REFUSALS)[number];

export function isFreeRefusal(value: unknown): value is FreeRefusal {
  return typeof value === "string" && (FREE_REFUSALS as readonly string[]).includes(value);
}

/** What the player tells a free viewer when a full video is not available to them. */
export const FREE_REFUSAL_MESSAGES: Record<FreeRefusal, string> = {
  FREE_DAILY_LIMIT:
    "You've watched today's free films. Trailers and teasers stay free. Join TNGO to watch everything.",
  FREE_REGION_UNAVAILABLE:
    "Free viewing isn't available in your country yet. Join TNGO to watch everything.",
  FREE_NETWORK_UNAVAILABLE:
    "Free viewing isn't available on this network. Turn off any VPN or proxy, or join TNGO to watch everything.",
  FREE_CHECK_REQUIRED: "Checking your browser before free playback.",
  MEMBERS_ONLY: "This is for TNGO members. Join TNGO to watch it.",
};

// Owner's list, 7 Dec 2026: US, UK, the EU, Norway, Iceland, Switzerland, Canada, South Africa
// and SADC, Australia, New Zealand, the Middle East kingdoms and the listed Asian territories.
const EU = "AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE";
const SADC = "AO BW KM CD SZ LS MG MW MU MZ NA SC ZA TZ ZM ZW";
const GULF = "SA JO BH AE OM KW QA";
const ASIA = "JP KR TW SG HK PH TH";
export const DEFAULT_FREE_COUNTRIES: readonly string[] = Object.freeze(
  `US GB CA AU NZ NO IS CH ${EU} ${SADC} ${GULF} ${ASIA}`.split(" "),
);
/** Countries where every free play, not only the first of the day, passes the human check. */
export const DEFAULT_STRICT_FREE_COUNTRIES: readonly string[] = Object.freeze(["PH", "TH"]);

/**
 * Datacenter, hosting and VPN-exit networks. Free playback from them is refused; members are not
 * affected. Consumer privacy relays (Cloudflare WARP, iCloud Private Relay) are not listed, because
 * real people browse through them.
 */
export const DEFAULT_BLOCKED_ASNS: readonly number[] = Object.freeze([
  16509,
  14618,
  8987, // Amazon AWS
  396982,
  19527, // Google Cloud
  8075,
  8068, // Microsoft Azure
  31898, // Oracle Cloud
  14061, // DigitalOcean
  16276, // OVHcloud
  24940,
  213230, // Hetzner
  63949, // Akamai Linode
  20473, // Vultr / Choopa
  51167, // Contabo
  12876, // Scaleway
  60781,
  28753, // Leaseweb
  45102, // Alibaba Cloud
  132203,
  45090, // Tencent Cloud
  9009, // M247 (VPN exits)
  60068, // Datacamp (VPN exits)
  212238, // Datacamp CDN77
  47583, // Hostinger
  8560, // IONOS
  36352, // ColoCrossing
  53667, // FranTech / BuyVM
  62567, // DigitalOcean
  14956, // RouterHosting
  40021, // Contabo US
  135377, // UCloud
  55286, // ServerMania
  46664, // VolumeDrive
  209, // Lumen hosting
]);

export type FreeViewingSettings = {
  dailyDeviceVideos: number;
  dailyIpVideos: number;
  countries: ReadonlySet<string>;
  strictCountries: ReadonlySet<string>;
  blockedAsns: ReadonlySet<number>;
  /** Cloudflare bot score (1 = bot, 99 = human). Below this, free playback is refused. */
  minBotScore: number;
};

type SettingsSource = Record<string, string | undefined>;

function whole(value: string | undefined, fallback: number, min: number, max: number) {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

function list(value: string | undefined) {
  return (value ?? "")
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Reads the owner's settings, keeping the decided defaults for anything unset or malformed. */
export function freeViewingSettings(source: SettingsSource = {}): FreeViewingSettings {
  const codes = (value: string | undefined) =>
    list(value)
      .map((code) => code.toUpperCase())
      .filter((code) => /^[A-Z]{2}$/.test(code));
  const countries = codes(source.TNGO_FREE_COUNTRIES);
  const strict = codes(source.TNGO_FREE_STRICT_COUNTRIES);
  const asns = list(source.TNGO_FREE_BLOCKED_ASNS)
    .map(Number)
    .filter((asn) => Number.isSafeInteger(asn) && asn > 0);
  return {
    dailyDeviceVideos: whole(source.TNGO_FREE_DAILY_DEVICE_VIDEOS, 3, 0, 50),
    dailyIpVideos: whole(source.TNGO_FREE_DAILY_IP_VIDEOS, 10, 0, 500),
    countries: new Set(countries.length ? countries : DEFAULT_FREE_COUNTRIES),
    strictCountries: new Set(
      source.TNGO_FREE_STRICT_COUNTRIES === undefined ? DEFAULT_STRICT_FREE_COUNTRIES : strict,
    ),
    blockedAsns: new Set([...DEFAULT_BLOCKED_ASNS, ...asns]),
    minBotScore: whole(source.TNGO_FREE_MIN_BOT_SCORE, 30, 1, 99),
  };
}

/** The parts of Cloudflare's request metadata the free tier reads. */
export type FreeRequestSignals = {
  country?: string | null;
  asn?: number | null;
  /** Present only where the zone's plan exposes Bot Management. */
  botScore?: number | null;
  verifiedBot?: boolean | null;
};

/** Network screening for a free play. Members are never screened. */
export function screenFreeRequest(
  signals: FreeRequestSignals,
  settings: FreeViewingSettings,
): FreeRefusal | null {
  const country = (signals.country ?? "").toUpperCase();
  if (!settings.countries.has(country)) return "FREE_REGION_UNAVAILABLE";
  if (typeof signals.asn === "number" && settings.blockedAsns.has(signals.asn))
    return "FREE_NETWORK_UNAVAILABLE";
  // Verified crawlers read pages and structured data; they never need a playback token.
  if (signals.verifiedBot) return "FREE_NETWORK_UNAVAILABLE";
  if (typeof signals.botScore === "number" && signals.botScore < settings.minBotScore)
    return "FREE_NETWORK_UNAVAILABLE";
  return null;
}

/** True when this country's free viewers pass the human check before every free play. */
export function humanCheckEveryPlay(
  country: string | null | undefined,
  settings: FreeViewingSettings,
) {
  return settings.strictCountries.has((country ?? "").toUpperCase());
}

/** The free meter's day: UTC calendar day, so every viewer's allowance resets at one time. */
export function freeViewingDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * The address the IP backstop counts. IPv6 households share a /64, so that prefix is the unit;
 * IPv4 is counted whole. Returns null for anything that is not an IP address.
 */
export function freeViewingNetworkKey(ip: string | null | undefined) {
  const value = (ip ?? "").trim().toLowerCase();
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value)) {
    return value.split(".").every((part) => Number(part) <= 255) ? value : null;
  }
  if (!value.includes(":") || !/^[0-9a-f:.]+$/.test(value) || value.length > 45) return null;
  const [head, tail = ""] = value.split("::");
  if (value.split("::").length > 2) return null;
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (!value.includes("::") && missing !== 0)) return null;
  const groups = [...left, ...Array(missing).fill("0"), ...right];
  if (groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return (
    groups
      .slice(0, 4)
      .map((group) => group.padStart(4, "0"))
      .join(":") + "::/64"
  );
}

/**
 * Lifetime of a free viewer's signed manifest. Mux stops playback when the token expires, so it
 * covers the film plus a short pause allowance and no more: a scraped URL is useless soon after.
 */
export function freePlaybackTokenSeconds(durationMs?: number | null) {
  const film =
    typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs > 0
      ? Math.ceil(durationMs / 1000)
      : 60 * 60;
  return Math.min(2 * 60 * 60, Math.max(15 * 60, film + 10 * 60));
}

/** A film's key in the meter and the free-view totals: its kind and its public id. */
export type FreeMediaKind = "official" | "creator" | "business";
export function freeMediaKey(kind: FreeMediaKind, id: string) {
  if (!/^[A-Za-z0-9_.:-]{1,130}$/.test(id)) throw new Error("FREE_MEDIA_ID_INVALID");
  return `${kind}:${id}`;
}

/** The media key kind of a Studio channel's videos, by channel type. */
const CHANNEL_MEDIA_KINDS: Record<string, FreeMediaKind> = {
  manufacturer: "official",
  creator: "creator",
  business: "business",
};
export function channelMediaKind(channelType: string): FreeMediaKind | null {
  return CHANNEL_MEDIA_KINDS[channelType] ?? null;
}

/** Who a counted view belongs to. Free viewers and verified paid members are always reported apart. */
export const VIEW_AUDIENCES = ["member", "free"] as const;
export type ViewAudience = (typeof VIEW_AUDIENCES)[number];
