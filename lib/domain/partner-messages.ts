export const PARTNER_SLOTS = [
  "home_after_origin",
  "home_after_hunting",
  "home_before_events",
] as const;

export const PARTNER_STATUSES = [
  "draft",
  "scheduled",
  "active",
  "paused",
  "archived",
  "deleted",
] as const;

export const PARTNER_DISCLOSURES = [
  "partner_message",
  "presented_by",
  "tngo_house_message",
] as const;

export const PARTNER_THEMES = ["signal", "field", "studio"] as const;

export type PartnerSlot = (typeof PARTNER_SLOTS)[number];
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];
export type PartnerDisclosure = (typeof PARTNER_DISCLOSURES)[number];
export type PartnerTheme = (typeof PARTNER_THEMES)[number];

export type PartnerMessageInput = {
  internalName: string;
  partnerName: string;
  disclosureLabel: PartnerDisclosure;
  paidPlacement?: boolean;
  headline: string;
  body: string;
  ctaLabel: string;
  desktopAssetId: string | null;
  altText: string;
  destinationUrl: string | null;
  destinationHost: string | null;
  slotKey: PartnerSlot;
  position: number;
  presentationTheme: PartnerTheme;
  status: PartnerStatus;
  startsAt: string | null;
  endsAt: string | null;
};

export const housePartnerMessages: ReadonlyArray<
  PartnerMessageInput & { id: string; createIdempotencyKey: string }
> = [
  {
    id: "partner_house_origin_v11",
    createIdempotencyKey: "seed:v11:home_after_origin",
    internalName: "TNGO Origin launch signal",
    partnerName: "TNGO TV",
    disclosureLabel: "tngo_house_message",
    headline: "Original stories need an independent signal.",
    body: "TNGO Origin is preparing trailers for exclusive, TNGO-produced programming.",
    ctaLabel: "Explore TNGO Origin",
    desktopAssetId: null,
    altText: "",
    destinationUrl: "/#tngo-origin",
    destinationHost: "tngo.tv",
    slotKey: "home_after_origin",
    position: 10,
    presentationTheme: "signal",
    status: "active",
    startsAt: null,
    endsAt: null,
  },
  {
    id: "partner_house_field_v11",
    createIdempotencyKey: "seed:v11:home_after_hunting",
    internalName: "Shooting and hunting channel signal",
    partnerName: "TNGO TV",
    disclosureLabel: "tngo_house_message",
    headline: "The field deserves better coverage.",
    body: "Shooting sports and hunting, built as permanent channels—not seasonal content.",
    ctaLabel: "See the channels",
    desktopAssetId: null,
    altText: "",
    destinationUrl: "/#shooting-sports",
    destinationHost: "tngo.tv",
    slotKey: "home_after_hunting",
    position: 10,
    presentationTheme: "field",
    status: "active",
    startsAt: null,
    endsAt: null,
  },
  {
    id: "partner_house_brands_v11",
    createIdempotencyKey: "seed:v11:home_before_events",
    internalName: "Verified channel separation signal",
    partnerName: "TNGO TV",
    disclosureLabel: "tngo_house_message",
    headline: "Official channels. Independent editorial.",
    body: "Verified brand stories stay clearly sourced and separate from TNGO reporting.",
    ctaLabel: "Meet the founding brands",
    desktopAssetId: null,
    altText: "",
    destinationUrl: "/#brands",
    destinationHost: "tngo.tv",
    slotKey: "home_before_events",
    position: 10,
    presentationTheme: "studio",
    status: "active",
    startsAt: null,
    endsAt: null,
  },
];

export function isPartnerSlot(value: string): value is PartnerSlot {
  return (PARTNER_SLOTS as readonly string[]).includes(value);
}

export function isPartnerStatus(value: string): value is PartnerStatus {
  return (PARTNER_STATUSES as readonly string[]).includes(value);
}

export function isPartnerDisclosure(value: string): value is PartnerDisclosure {
  return (PARTNER_DISCLOSURES as readonly string[]).includes(value);
}

export function isPartnerTheme(value: string): value is PartnerTheme {
  return (PARTNER_THEMES as readonly string[]).includes(value);
}

function localOrPrivateHost(hostname: string) {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    normalized === "localhost" ||
    normalized === "0.0.0.0" ||
    normalized === "::1" ||
    normalized.endsWith(".local") ||
    normalized.endsWith(".internal")
  ) {
    return true;
  }

  const octets = normalized.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)
  ) {
    return normalized.includes(":");
  }
  return (
    octets[0] === 10 ||
    octets[0] === 127 ||
    (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  );
}

export function normalizePartnerDestination(value: unknown) {
  const supplied = typeof value === "string" ? value.trim() : "";
  if (!supplied) return { destinationUrl: null, destinationHost: null };
  if (supplied.startsWith("//") || supplied.includes("\\")) return null;

  if (supplied.startsWith("/")) {
    const destination = new URL(supplied, "https://tngo.tv");
    if (destination.origin !== "https://tngo.tv") return null;
    return {
      destinationUrl: `${destination.pathname}${destination.search}${destination.hash}`,
      destinationHost: "tngo.tv",
    };
  }

  let destination: URL;
  try {
    destination = new URL(supplied);
  } catch {
    return null;
  }
  if (
    ["https://tngo.tv"].includes(destination.origin) &&
    !destination.username &&
    !destination.password
  ) {
    return {
      destinationUrl: `${destination.pathname}${destination.search}${destination.hash}`,
      destinationHost: "tngo.tv",
    };
  }
  if (
    destination.protocol !== "https:" ||
    destination.username ||
    destination.password ||
    localOrPrivateHost(destination.hostname)
  ) {
    return null;
  }
  return {
    destinationUrl: destination.toString(),
    destinationHost: destination.hostname.toLowerCase(),
  };
}

function normalizedDate(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function validatePartnerMessageInput(
  payload: Record<string, unknown>,
): { value: PartnerMessageInput; error: null } | { value: null; error: string } {
  const internalName = typeof payload.internalName === "string" ? payload.internalName.trim() : "";
  const partnerName = typeof payload.partnerName === "string" ? payload.partnerName.trim() : "";
  const disclosureLabel =
    typeof payload.disclosureLabel === "string" ? payload.disclosureLabel.trim() : "";
  const headline = typeof payload.headline === "string" ? payload.headline.trim() : "";
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  const ctaLabel = typeof payload.ctaLabel === "string" ? payload.ctaLabel.trim() : "";
  const desktopAssetId =
    typeof payload.desktopAssetId === "string" && payload.desktopAssetId.trim()
      ? payload.desktopAssetId.trim()
      : null;
  const altText = typeof payload.altText === "string" ? payload.altText.trim() : "";
  const slotKey = typeof payload.slotKey === "string" ? payload.slotKey.trim() : "";
  const presentationTheme =
    typeof payload.presentationTheme === "string" ? payload.presentationTheme.trim() : "";
  const status = typeof payload.status === "string" ? payload.status.trim() : "";
  const position = Number(payload.position);
  const startsAt = normalizedDate(payload.startsAt);
  const endsAt = normalizedDate(payload.endsAt);
  const destination = normalizePartnerDestination(payload.destinationUrl);

  if (!internalName || !partnerName || !headline) {
    return { value: null, error: "Internal name, partner name and headline are required." };
  }
  if (
    internalName.length > 120 ||
    partnerName.length > 100 ||
    headline.length > 140 ||
    body.length > 320 ||
    ctaLabel.length > 60 ||
    altText.length > 240
  ) {
    return {
      value: null,
      error: "One or more partner-message fields exceed their maximum length.",
    };
  }
  if (payload.paidPlacement !== undefined && typeof payload.paidPlacement !== "boolean")
    return { value: null, error: "Invalid paid placement flag." };
  if (!isPartnerDisclosure(disclosureLabel)) {
    return { value: null, error: "Select a supported disclosure label." };
  }
  if (!isPartnerSlot(slotKey)) {
    return { value: null, error: "Select a fixed TNGO homepage placement." };
  }
  if (!isPartnerTheme(presentationTheme)) {
    return { value: null, error: "Select a supported presentation theme." };
  }
  if (!isPartnerStatus(status)) {
    return { value: null, error: "Select a supported lifecycle status." };
  }
  if (status === "deleted") {
    return { value: null, error: "Use the delete action to remove a partner message." };
  }
  if (!Number.isSafeInteger(position) || position < 0 || position > 10_000) {
    return { value: null, error: "Position must be a whole number between 0 and 10,000." };
  }
  if (startsAt === undefined || endsAt === undefined) {
    return { value: null, error: "Schedule dates must be valid." };
  }
  if (startsAt && endsAt && startsAt >= endsAt) {
    return { value: null, error: "The end of the schedule must be after its start." };
  }
  if (status === "scheduled" && !startsAt) {
    return { value: null, error: "Scheduled messages need a start date and time." };
  }
  if (!destination) {
    return { value: null, error: "Use an HTTPS destination or a safe path on TNGO TV." };
  }
  if ((ctaLabel && !destination.destinationUrl) || (!ctaLabel && destination.destinationUrl)) {
    return { value: null, error: "CTA text and its destination must be supplied together." };
  }
  if (desktopAssetId && !altText) {
    return { value: null, error: "Alternative text is required when artwork is attached." };
  }

  return {
    value: {
      internalName,
      partnerName,
      disclosureLabel,
      ...(payload.paidPlacement === true ? { paidPlacement: true } : {}),
      headline,
      body,
      ctaLabel,
      desktopAssetId,
      altText,
      destinationUrl: destination.destinationUrl,
      destinationHost: destination.destinationHost,
      slotKey,
      position,
      presentationTheme,
      status,
      startsAt,
      endsAt,
    },
    error: null,
  };
}
