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
    ? width === 1920 && height === 1080
    : shape === "story"
      ? width === 1080 && height === 1920
      : width === 1080 && height === 1350;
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
/** Packaged brand images that ship with smaller copies (`<name>-<width>.webp` for 384, 640, 1080
 * and 1440 pixels, each narrower than the original), with the original's width. */
const PACKAGED_IMAGES = new Map([
  ["/brands/pof/media/pof-rifle-mountain-rock-wide.webp", 1920],
  ["/brands/hardy/media/carbon-hunter-hero-wide.webp", 1920],
  ["/brands/archon/media/archon-pistol-lineup-red-wide.webp", 1920],
  ["/brands/archon/media/archon-modular-grip-detail.webp", 1800],
  ["/brands/archon/media/archon-type-b-slide-detail.webp", 1800],
  ["/brands/archon/media/archon-pistol-lineup-red.webp", 1800],
  ["/brands/grayboe/media/grayboe-eagle-product-profile-wide.webp", 1920],
  ["/brands/pof/flares/pof-welcome.webp", 1440],
  ["/brands/hardy/flares/hardy-welcome.webp", 1200],
  ["/brands/archon/flares/archon-welcome.webp", 1184],
  ["/brands/grayboe/flares/grayboe-welcome.webp", 1080],
]);

/** The srcset for a packaged brand image (its smaller copies plus the original), so the browser
 * fetches the copy that fits where it is drawn. Other images: undefined. */
export function packagedImageSet(src: string | undefined) {
  const original = src ? PACKAGED_IMAGES.get(src) : undefined;
  if (!src || !original) return undefined;
  const stem = src.slice(0, -".webp".length);
  return [384, 640, 1080, 1440]
    .filter((width) => width < original)
    .map((width) => `${stem}-${width}.webp ${width}w`)
    .concat(`${src} ${original}w`)
    .join(", ");
}

/** A Flare photo lives in the private bucket, or (for brand photos the site already ships, e.g.
 * the owner-approved welcome Flares) in the site's own brand folder: `static:/brands/<brand>/flares/<file>`.
 * Returns that site path, or undefined for a bucket key or an unknown static key. */
export function staticFlarePath(imageKey: string) {
  return /^static:(\/brands\/(?:archon|hardy|pof|grayboe)\/flares\/[a-z0-9-]+\.(?:webp|jpg|png))$/.exec(
    imageKey,
  )?.[1];
}
