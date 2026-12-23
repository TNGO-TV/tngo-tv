/** Public presentation accepts real, correctly shaped assets only. */
export const BRAND_IMAGE_WIDTHS = [320, 640, 960, 1280, 1920, 2560] as const;
// The 326px phone card and 384px desktop card need intermediate stills at 1× and higher densities.
export const BRAND_STILL_WIDTHS = [320, 384, 608, 640, 768, 960, 1024, 1280, 1920, 2560] as const;
export const BRAND_LOGO_WIDTHS = [96, 160, 240, 480, 720] as const;
/** Published artwork uses the same reviewed-asset route for every signed brand. */
export function optimizedBrandLogo(source: string) {
  if (
    /^\/api\/v1\/brand-artwork\/[^/?]+\/(logo_on_dark|logo_on_light|compact_mark)(?:\?|$)/.test(
      source,
    )
  ) {
    const url = new URL(source, "https://tngo.local");
    const derivative = (width: number) => {
      url.searchParams.set("w", String(width));
      return url.pathname + url.search;
    };
    return {
      src: derivative(240),
      srcSet: BRAND_LOGO_WIDTHS.map((width) => `${derivative(width)} ${width}w`).join(", "),
    };
  }
  return { src: source, srcSet: undefined };
}
/** A channel's mark for a small tile, on the background it was drawn for. Uploaded compact marks and
 * dark-surface logos are light artwork; only the light-surface logo is dark. */
export function channelMark(logo: {
  compact?: string;
  hero?: string;
  card?: string;
  surface: "light" | "dark";
}): { logo: string; surface: "light" | "dark" } {
  const uploaded = [logo.compact, logo.hero].find((source) =>
    /-artwork\/[^/?]+\/(?:compact_mark|logo_on_dark)(?:\?|$)/.test(source ?? ""),
  );
  if (uploaded) return { logo: optimizedBrandLogo(uploaded).src, surface: "dark" };
  const source = logo.compact || logo.card || logo.hero || "";
  return { logo: optimizedBrandLogo(source).src, surface: logo.surface };
}
export function exactMediaShape(width: number, height: number, shape: "film" | "story" | "flare") {
  // Same rule as lib/domain/upload-standard.ts: TNGO's exact shape, at TNGO's size or larger.
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)) return false;
  const [w, h] = shape === "film" ? [1920, 1080] : shape === "story" ? [1080, 1920] : [1080, 1350];
  return width >= w && height >= h && width * h === height * w;
}
export function brandStillPath(slug: string, id: string, version: string, width = 1280) {
  return `/api/v1/brand-still/${encodeURIComponent(slug)}?item=${encodeURIComponent(id)}&v=${encodeURIComponent(version)}&width=${width}`;
}
export function brandStillSet(slug: string, id: string, version: string) {
  return BRAND_STILL_WIDTHS.map(
    (width) => `${brandStillPath(slug, id, version, width)} ${width}w`,
  ).join(", ");
}

export type BrandMediaTile = {
  id: string;
  title: string;
  label?: string;
  image: string;
  srcSet?: string;
  href: string;
  width: number;
  height: number;
  playbackEndpoint?: string;
  captionsEndpoint?: string;
  /** Running time, shown on the card with a play mark so a visitor can tell a video from a photo. */
  durationMs?: number;
};

/** A video's running time as a card shows it: 0:18, 2:05, 1:02:09. */
export function videoDuration(ms: number | null | undefined): string | null {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return null;
  const total = Math.max(1, Math.round(ms / 1000));
  const h = Math.floor(total / 3600),
    m = Math.floor((total % 3600) / 60),
    s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
