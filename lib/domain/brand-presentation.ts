/** Public presentation accepts real, correctly shaped assets only. */
export const BRAND_IMAGE_WIDTHS = [320, 640, 960, 1280, 1920, 2560] as const;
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
  // Existing retained repository assets have prebuilt lossless derivatives.
  const names: Record<string, string> = {
    "/brands/pof/pof-horizontal-white.png": "pof",
    "/hardy/hardy-logo-white.png": "hardy",
    "/brands/archon/archon-wordmark-white-transparent.png": "archon",
    "/brands/grayboe/grayboe-wordmark-white.png": "grayboe",
  };
  const name = names[source];
  return name
    ? {
        src: `/brands/logos/${name}-240.webp`,
        srcSet: `/brands/logos/${name}-240.webp 240w, /brands/logos/${name}-720.webp ${name === "hardy" ? 494 : 720}w`,
      }
    : { src: source, srcSet: undefined };
}
export function exactMediaShape(width: number, height: number, shape: "film" | "story" | "flare") {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0)
    return false;
  return shape === "film"
    ? width * 9 === height * 16
    : shape === "story"
      ? width * 16 === height * 9
      : width * 5 === height * 4;
}
export function brandStillPath(slug: string, id: string, version: string, width = 1280) {
  return `/api/v1/brand-still/${encodeURIComponent(slug)}?item=${encodeURIComponent(id)}&v=${encodeURIComponent(version)}&width=${width}`;
}
export function brandStillSet(slug: string, id: string, version: string) {
  return BRAND_IMAGE_WIDTHS.map(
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

// Founding brand stills packaged with smaller copies next to the 1920-pixel original.
const PACKAGED_STILLS = new Set([
  "/brands/pof/media/pof-rifle-mountain-rock-wide.webp",
  "/brands/hardy/media/carbon-hunter-hero-wide.webp",
  "/brands/archon/media/archon-pistol-lineup-red-wide.webp",
  "/brands/grayboe/media/grayboe-eagle-product-profile-wide.webp",
]);

/** The srcset for a packaged brand still (384, 640 and 1080 pixels plus the original), so the
 * browser fetches the copy that fits where it is drawn. Other images: undefined. */
export function packagedStillSet(src: string | undefined) {
  if (!src || !PACKAGED_STILLS.has(src)) return undefined;
  const stem = src.slice(0, -".webp".length);
  return [384, 640, 1080]
    .map((width) => `${stem}-${width}.webp ${width}w`)
    .concat(`${src} 1920w`)
    .join(", ");
}
