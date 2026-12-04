export type ChannelArtworkImage = {
  mimeType: "image/png" | "image/jpeg" | "image/webp";
  extension: "png" | "jpg" | "webp";
  width: number;
  height: number;
  hasAlpha: boolean;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_START_OF_FRAME = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

export function inspectChannelArtwork(bytes: Uint8Array): ChannelArtworkImage | null {
  return inspectPng(bytes) ?? inspectJpeg(bytes) ?? inspectWebp(bytes);
}

export function normalizeArtworkMimeType(value: string) {
  const normalized = value.trim().toLowerCase();
  return normalized === "image/jpg" ? "image/jpeg" : normalized;
}

export function artworkFilenameMatches(filename: string, image: ChannelArtworkImage) {
  const extension = filename.trim().toLowerCase().split(".").pop() ?? "";
  if (image.extension === "jpg") return extension === "jpg" || extension === "jpeg";
  return extension === image.extension;
}

export function safeChannelArtworkFilename(
  filename: string,
  extension: ChannelArtworkImage["extension"],
) {
  const stem =
    filename
      .normalize("NFKC")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-.]+|[-.]+$/g, "")
      .slice(0, 120) || "channel-artwork";
  return `${stem}.${extension}`;
}

function inspectPng(bytes: Uint8Array): ChannelArtworkImage | null {
  if (bytes.length < 45 || PNG_SIGNATURE.some((value, index) => bytes[index] !== value))
    return null;

  let offset = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  let firstChunk = true;
  let transparencyChunk = false;
  while (offset + 12 <= bytes.length) {
    const length = readUint32Be(bytes, offset);
    const chunkEnd = offset + 12 + length;
    if (!Number.isSafeInteger(length) || length > bytes.length || chunkEnd > bytes.length)
      return null;
    const type = ascii(bytes, offset + 4, 4);
    if (firstChunk && (type !== "IHDR" || length !== 13)) return null;
    if (type === "IHDR") {
      width = readUint32Be(bytes, offset + 8);
      height = readUint32Be(bytes, offset + 12);
      const bitDepth = bytes[offset + 16] ?? -1;
      colorType = bytes[offset + 17] ?? -1;
      const compression = bytes[offset + 18] ?? -1;
      const filter = bytes[offset + 19] ?? -1;
      const interlace = bytes[offset + 20] ?? -1;
      if (
        !validPngBitDepth(bitDepth, colorType) ||
        compression !== 0 ||
        filter !== 0 ||
        ![0, 1].includes(interlace)
      ) {
        return null;
      }
    } else if (type === "tRNS") {
      transparencyChunk = length > 0;
    } else if (type === "IEND") {
      if (length !== 0 || chunkEnd !== bytes.length || !validDimensions(width, height)) return null;
      return {
        mimeType: "image/png",
        extension: "png",
        width,
        height,
        hasAlpha: colorType === 4 || colorType === 6 || transparencyChunk,
      };
    }
    firstChunk = false;
    offset = chunkEnd;
  }
  return null;
}

function inspectJpeg(bytes: Uint8Array): ChannelArtworkImage | null {
  if (
    bytes.length < 64 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    return null;
  }

  let offset = 2;
  let width = 0;
  let height = 0;
  while (offset < bytes.length - 2) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xda) {
      return validDimensions(width, height)
        ? { mimeType: "image/jpeg", extension: "jpg", width, height, hasAlpha: false }
        : null;
    }
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker !== undefined && marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length - 2) return null;
    const segmentLength = readUint16Be(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length - 2) return null;
    if (marker !== undefined && JPEG_START_OF_FRAME.has(marker)) {
      if (segmentLength < 7) return null;
      height = readUint16Be(bytes, offset + 3);
      width = readUint16Be(bytes, offset + 5);
    }
    offset += segmentLength;
  }
  return null;
}

function inspectWebp(bytes: Uint8Array): ChannelArtworkImage | null {
  if (
    bytes.length < 30 ||
    ascii(bytes, 0, 4) !== "RIFF" ||
    ascii(bytes, 8, 4) !== "WEBP" ||
    readUint32Le(bytes, 4) + 8 !== bytes.length
  ) {
    return null;
  }

  const chunkType = ascii(bytes, 12, 4);
  const chunkLength = readUint32Le(bytes, 16);
  const paddedChunkEnd = 20 + chunkLength + (chunkLength % 2);
  if (paddedChunkEnd > bytes.length) return null;

  let width = 0;
  let height = 0;
  let hasAlpha = false;
  if (chunkType === "VP8X" && chunkLength >= 10) {
    const flags = bytes[20] ?? 0;
    if ((flags & 0x02) !== 0) return null;
    hasAlpha = (flags & 0x10) !== 0;
    width = 1 + readUint24Le(bytes, 24);
    height = 1 + readUint24Le(bytes, 27);
  } else if (
    chunkType === "VP8 " &&
    chunkLength >= 10 &&
    bytes[23] === 0x9d &&
    bytes[24] === 0x01 &&
    bytes[25] === 0x2a
  ) {
    width = readUint16Le(bytes, 26) & 0x3fff;
    height = readUint16Le(bytes, 28) & 0x3fff;
  } else if (chunkType === "VP8L" && chunkLength >= 5 && bytes[20] === 0x2f) {
    width = 1 + (bytes[21] ?? 0) + (((bytes[22] ?? 0) & 0x3f) << 8);
    height =
      1 + ((bytes[22] ?? 0) >> 6) + ((bytes[23] ?? 0) << 2) + (((bytes[24] ?? 0) & 0x0f) << 10);
    hasAlpha = true;
  }
  return validDimensions(width, height)
    ? { mimeType: "image/webp", extension: "webp", width, height, hasAlpha }
    : null;
}

function validPngBitDepth(bitDepth: number, colorType: number) {
  if (colorType === 0) return [1, 2, 4, 8, 16].includes(bitDepth);
  if (colorType === 2 || colorType === 4 || colorType === 6) return [8, 16].includes(bitDepth);
  if (colorType === 3) return [1, 2, 4, 8].includes(bitDepth);
  return false;
}

function validDimensions(width: number, height: number) {
  return (
    Number.isSafeInteger(width) &&
    Number.isSafeInteger(height) &&
    width > 0 &&
    height > 0 &&
    width <= 16_384 &&
    height <= 16_384
  );
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  if (offset < 0 || offset + length > bytes.length) return "";
  return String.fromCharCode(...bytes.slice(offset, offset + length));
}

function readUint16Be(bytes: Uint8Array, offset: number) {
  return ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
}

function readUint16Le(bytes: Uint8Array, offset: number) {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8);
}

function readUint24Le(bytes: Uint8Array, offset: number) {
  return (bytes[offset] ?? 0) | ((bytes[offset + 1] ?? 0) << 8) | ((bytes[offset + 2] ?? 0) << 16);
}

function readUint32Be(bytes: Uint8Array, offset: number) {
  return (
    (bytes[offset] ?? 0) * 0x1000000 +
    ((bytes[offset + 1] ?? 0) << 16) +
    ((bytes[offset + 2] ?? 0) << 8) +
    (bytes[offset + 3] ?? 0)
  );
}

function readUint32Le(bytes: Uint8Array, offset: number) {
  return (
    (bytes[offset] ?? 0) +
    ((bytes[offset + 1] ?? 0) << 8) +
    ((bytes[offset + 2] ?? 0) << 16) +
    (bytes[offset + 3] ?? 0) * 0x1000000
  );
}
