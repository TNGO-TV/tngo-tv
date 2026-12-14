export const HERO_RULES = Object.freeze({
  ratio: 16 / 9, // All delivered sizes are 16:9.
  minRatio: 4 / 3,
  maxRatio: 16 / 9,
  minWidth: 1920,
  minHeight: 1080,
  maxBytes: 25 * 1024 * 1024,
  types: ["image/jpeg", "image/png", "image/webp"] as const,
});
export const HERO_WIDTHS = [640, 1280, 1920] as const;

export type ImageInfo = { type: (typeof HERO_RULES.types)[number]; width: number; height: number };

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b: Uint8Array, i: number) =>
  ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];

/** Reads the type and pixel size from the file header (JPEG, PNG or WebP). */
export function readImageInfo(bytes: Uint8Array): ImageInfo | null {
  if (bytes.length < 30) return null;
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { type: "image/png", width: u32be(bytes, 16), height: u32be(bytes, 20) };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      const marker = bytes[i + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const length = u16be(bytes, i + 2);
      // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { type: "image/jpeg", height: u16be(bytes, i + 5), width: u16be(bytes, i + 7) };
      }
      i += 2 + length;
    }
    return null;
  }
  const ascii = (from: number, n: number) => String.fromCharCode(...bytes.slice(from, from + n));
  if (ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X")
      return { type: "image/webp", width: u24le(bytes, 24) + 1, height: u24le(bytes, 27) + 1 };
    if (chunk === "VP8 ")
      return {
        type: "image/webp",
        width: u16le(bytes, 26) & 0x3fff,
        height: u16le(bytes, 28) & 0x3fff,
      };
    if (chunk === "VP8L") {
      const b = bytes.slice(21, 25);
      return {
        type: "image/webp",
        width: 1 + (((b[1] & 0x3f) << 8) | b[0]),
        height: 1 + (((b[3] & 0x0f) << 10) | (b[2] << 2) | ((b[1] & 0xc0) >> 6)),
      };
    }
  }
  return null;
}

/** Plain-English reason when a headline photo does not meet the standard, or null when it does. */
export function originalPhotoProblem(info: ImageInfo | null, byteLength: number): string | null {
  if (!info) return "The headline photo must be a JPG, PNG or WebP image.";
  if (byteLength > HERO_RULES.maxBytes)
    return `The headline photo is ${(byteLength / 1048576).toFixed(1)} MB; keep it under 25 MB.`;
  const ratio = info.width / info.height;
  if (ratio < HERO_RULES.minRatio || ratio > HERO_RULES.maxRatio) {
    return `The headline photo is ${info.width}×${info.height}; use a landscape photo between 4:3 and 16:9.`;
  }
  if (info.width < HERO_RULES.minWidth || info.height < HERO_RULES.minHeight) {
    return `The headline photo is ${info.width}×${info.height}; upload a landscape original at least 1920 pixels wide.`;
  }
  return null;
}

/** Validates an already framed legacy photo for direct display. */
export function heroProblem(info: ImageInfo | null, byteLength: number): string | null {
  if (!info || byteLength > HERO_RULES.maxBytes) return originalPhotoProblem(info, byteLength);
  if (Math.abs(info.width / info.height - 16 / 9) >= 0.002)
    return "For direct display, use a landscape photo at 16:9.";
  return info.width < 1600 || info.height < 900
    ? "A directly displayed photo must be at least 1600×900."
    : null;
}

export const heroImagePath = (key: string, width?: number) =>
  key.startsWith("/") ? key : `/news/images/${key}${width ? `?w=${width}` : ""}`;
export const heroSrcSet = (key: string) =>
  key.startsWith("/")
    ? undefined
    : HERO_WIDTHS.map((w) => `${heroImagePath(key, w)} ${w}w`).join(", ");
