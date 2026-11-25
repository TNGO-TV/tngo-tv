import { CHANNEL_ARTWORK_SPECS, channelArtworkSpec, channelVerificationLabel, type ChannelArtworkSlot } from "./channel-studio";

export const PAGE_SHELL_TABS = ["videos", "education", "about"] as const;
export type PageShellTab = (typeof PAGE_SHELL_TABS)[number];
export const PAGE_SHELL_KINDS = ["brand", "creator", "viewer"] as const;
export type PageShellKind = (typeof PAGE_SHELL_KINDS)[number];
export const PAGE_SHELL_REQUIRED_SLOTS = ["logo_on_light", "channel_hero", "channel_hero_mobile"] as const;

export type PageShellAsset = { slot: string; width: number; height: number; mimeType: string; byteSize: number };
export type PageShellInput = { kind: PageShellKind; name: string; description: string; assets: readonly PageShellAsset[] };
export type PageShellRejection = { slot: string; reason: string };

export function pageShellCanPublish(input: PageShellInput): { ok: true } | { ok: false; rejections: PageShellRejection[] } {
  const rejections: PageShellRejection[] = [];
  if (input.kind === "viewer") rejections.push({ slot: "kind", reason: "A viewer page cannot publish." });
  if (!input.name.trim()) rejections.push({ slot: "name", reason: "Name is required." });
  for (const slot of PAGE_SHELL_REQUIRED_SLOTS) {
    const spec = channelArtworkSpec(slot);
    if (!spec) {
      rejections.push({ slot, reason: "Artwork spec missing." });
      continue;
    }
    const asset = input.assets.find((item) => item.slot === slot);
    if (!asset) {
      rejections.push({ slot, reason: `${spec.title} is required. Canvas ${spec.width} x ${spec.height}px.` });
      continue;
    }
    if (asset.width !== spec.width || asset.height !== spec.height) rejections.push({ slot, reason: `${spec.title} must be exactly ${spec.width} x ${spec.height}px.` });
    if (!(spec.mimeTypes as readonly string[]).includes(asset.mimeType)) rejections.push({ slot, reason: `${spec.title} must be ${spec.formatLabel}.` });
    if (asset.byteSize > spec.maxBytes) rejections.push({ slot, reason: `${spec.title} is over the size limit.` });
  }
  return rejections.length ? { ok: false, rejections } : { ok: true };
}

export function pageShellControls(kind: PageShellKind) {
  return {
    kind,
    tabs: PAGE_SHELL_TABS,
    canPublishEducation: kind === "brand" || kind === "creator",
    canShowVerified: kind === "brand" || kind === "creator",
    verifiedLabel: channelVerificationLabel(kind === "creator" ? "creator" : "manufacturer"),
    verifiedMark: "tngo-badge",
    logoBakesVerified: false,
    slots: CHANNEL_ARTWORK_SPECS.map((spec) => spec.slot),
    required: PAGE_SHELL_REQUIRED_SLOTS,
  };
}

export function isPageShellSlot(value: string): value is ChannelArtworkSlot {
  return CHANNEL_ARTWORK_SPECS.some((spec) => spec.slot === value);
}
