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
};
