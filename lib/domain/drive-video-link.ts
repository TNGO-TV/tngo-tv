/** Google Drive video links: parse a shared link, and read an MP4's picture size from its header boxes. */

const DRIVE_ID = /^[A-Za-z0-9_-]{20,120}$/;

/** Accepts a Drive file id or a drive.google.com share link. Returns null for anything else. */
export function driveFileIdFrom(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (DRIVE_ID.test(value)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (
    !["drive.google.com", "drive.usercontent.google.com", "docs.google.com"].includes(url.hostname)
  )
    return null;
  const fromPath = /\/file\/d\/([^/]+)/.exec(url.pathname)?.[1];
  const id = fromPath ?? url.searchParams.get("id");
  return id && DRIVE_ID.test(id) ? id : null;
}

/** The only address TNGO fetches for a Drive import. The file must be shared as "anyone with the link". */
export function driveDownloadUrl(fileId: string) {
  if (!DRIVE_ID.test(fileId)) throw new Error("DRIVE_LINK_INVALID");
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
}

/** Total size from a Content-Range header such as "bytes 0-1023/68763795". */
export function contentRangeTotal(header: string | null) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(header ?? "");
  return match ? { start: Number(match[1]), end: Number(match[2]), total: Number(match[3]) } : null;
}

export type Mp4Picture = { width: number; height: number; durationSeconds: number | null };

function readBoxes(
  view: DataView,
  start: number,
  end: number,
  visit: (type: string, body: number, boxEnd: number) => void,
) {
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset);
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    let header = 8;
    if (size === 1) {
      if (offset + 16 > end) return;
      size = Number(view.getBigUint64(offset + 8));
      header = 16;
    } else if (size === 0) size = end - offset;
    if (size < header) return;
    const boxEnd = Math.min(end, offset + size);
    visit(type, offset + header, boxEnd);
    offset += size;
  }
}

/**
 * Reads display width/height of the first video track and the movie duration from a complete
 * `moov` box. Returns null when the box is incomplete or has no video track.
 */
export function mp4PictureFromMoov(bytes: Uint8Array): Mp4Picture | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const top: { moov?: [number, number] } = {};
  readBoxes(view, 0, bytes.byteLength, (type, body, end) => {
    if (type === "moov" && !top.moov) top.moov = [body, end];
  });
  if (!top.moov) return null;
  const [moovStart, moovEnd] = top.moov;
  let durationSeconds: number | null = null;
  let picture: { width: number; height: number } | null = null;
  readBoxes(view, moovStart, moovEnd, (type, body, end) => {
    if (type === "mvhd" && body + 32 <= end) {
      const version = view.getUint8(body);
      const timescale = view.getUint32(body + (version === 1 ? 20 : 12));
      const duration =
        version === 1 ? Number(view.getBigUint64(body + 24)) : view.getUint32(body + 16);
      if (timescale > 0) durationSeconds = Math.round((duration / timescale) * 10) / 10;
    }
    if (type === "trak" && !picture) {
      readBoxes(view, body, end, (inner, innerBody, innerEnd) => {
        if (inner !== "tkhd" || picture) return;
        const version = view.getUint8(innerBody);
        const sizeAt = innerBody + (version === 1 ? 88 : 76);
        if (sizeAt + 8 > innerEnd) return;
        const width = Math.round(view.getUint32(sizeAt) / 65536);
        const height = Math.round(view.getUint32(sizeAt + 4) / 65536);
        if (width > 0 && height > 0) picture = { width, height };
      });
    }
  });
  if (!picture) return null;
  const found = picture as { width: number; height: number };
  return { width: found.width, height: found.height, durationSeconds };
}
