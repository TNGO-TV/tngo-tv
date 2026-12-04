/** Only explicitly published, correctly shaped owner media enters a public slot. */
export type HomeMediaRecord = {
  slot: string;
  muxPlaybackId: string | null;
  playbackEndpoint?: string;
  srcSet?: string;
  image: string | null;
  width: number;
  height: number;
  title: string;
  alt: string;
  href: string;
  published: number;
};
export const publicTitle = (value: string) => Boolean(value.trim());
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
export function visibleHomeMedia(items: readonly HomeMediaRecord[]): HomeMediaRecord[] {
  return items.filter(
    (m) =>
      m.published === 1 &&
      m.width > 0 &&
      m.height > 0 &&
      Math.abs(m.width / m.height - mediaShape(m.slot)) < 0.002 &&
      (!m.href || localOrHttps(m.href)) &&
      !m.muxPlaybackId &&
      (!m.image || localOrHttps(m.image)) &&
      (m.playbackEndpoint
        ? m.playbackEndpoint === `/api/v1/homepage/slots/${encodeURIComponent(m.slot)}/playback`
        : Boolean(m.image)) &&
      (!m.title || publicTitle(m.title)),
  );
}
