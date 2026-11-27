/** Only explicitly published, correctly shaped owner media enters a public slot. */
export type HomeMediaRecord = {
  slot: string;
  muxPlaybackId: string | null;
  srcSet?: string;
  image: string | null;
  width: number;
  height: number;
  title: string;
  alt: string;
  href: string;
  published: number;
};
export const publicTitle = (value: string) =>
  Boolean(value.trim()) &&
  !/^(?:tngo\s+)?(?:test|demo|example|sample|fixture|placeholder)(?:[\s:_—-]|$)/i.test(
    value.trim(),
  );
export function localOrHttps(value: string): boolean {
  return /^\/(?!\/)[^\s\\]*$/.test(value) || /^https:\/\/[^\s]+$/.test(value);
}
export function mediaShape(slot: string) {
  return slot === "hero-phone" || slot === "stories"
    ? 9 / 16
    : slot === "flares" || slot.startsWith("opportunity-")
      ? 4 / 5
      : slot === "app-screen"
        ? 390 / 844
        : slot === "app-icon"
          ? 1
          : slot === "app-store" || slot === "google-play"
            ? 3
            : 16 / 9;
}
export function visibleHomeMedia(
  items: readonly HomeMediaRecord[],
): HomeMediaRecord[] {
  return items.filter(
    (m) =>
      m.published === 1 &&
      m.width > 0 &&
      m.height > 0 &&
      Math.abs(m.width / m.height - mediaShape(m.slot)) < 0.002 &&
      (!m.href || localOrHttps(m.href)) &&
      (Boolean(m.image && localOrHttps(m.image)) ||
        Boolean(m.muxPlaybackId && /^[a-zA-Z0-9]+$/.test(m.muxPlaybackId))) &&
      (!m.title || publicTitle(m.title)),
  );
}
