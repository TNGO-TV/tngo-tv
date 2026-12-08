import {
  contentRangeTotal,
  driveDownloadUrl,
  mp4PictureFromMoov,
  type Mp4Picture,
} from "../domain/drive-video-link";
import { BrandStudioInputError } from "./brand-studio";

const MAX_MOOV_BYTES = 16 * 1024 * 1024;

const fail = (code: string, message: string, status = 400): never => {
  throw new BrandStudioInputError(code, message, status);
};

/** Fetches bytes [start, end] (inclusive) of a link-shared Drive file and checks the range reply. */
export async function driveRange(fileId: string, start: number, end: number, signal?: AbortSignal) {
  const response = await fetch(driveDownloadUrl(fileId), {
    headers: { range: `bytes=${start}-${end}` },
    redirect: "follow",
    signal,
  });
  const range = contentRangeTotal(response.headers.get("content-range"));
  const type = (response.headers.get("content-type") ?? "").toLowerCase();
  if (response.status === 401 || response.status === 403 || response.status === 404)
    fail(
      "DRIVE_LINK_UNAVAILABLE",
      "TNGO can't open this Drive file. Share it as “Anyone with the link” and try again.",
    );
  if (response.status !== 206 || !range || range.start !== start || type.startsWith("text/html"))
    fail(
      "DRIVE_LINK_UNAVAILABLE",
      "Drive did not return this video. Check the link is shared.",
      502,
    );
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== Math.min(end, range!.total - 1) - start + 1)
    fail("DRIVE_LINK_UNAVAILABLE", "Drive returned an incomplete part. Try again.", 502);
  return { bytes, total: range!.total };
}

function boxHeader(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let size = view.getUint32(0);
  const type = String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]);
  if (size === 1 && bytes.byteLength >= 16) size = Number(view.getBigUint64(8));
  return { size, type };
}

/** Size, picture size and duration of a link-shared Drive MP4/MOV, read from its header boxes only. */
export async function probeDriveVideo(
  fileId: string,
  signal?: AbortSignal,
): Promise<Mp4Picture & { byteSize: number }> {
  const first = await driveRange(fileId, 0, 15, signal);
  const total = first.total;
  let offset = 0;
  let header = first.bytes;
  for (let step = 0; step < 64 && offset + 8 <= total; step++) {
    if (offset !== 0) header = (await driveRange(fileId, offset, offset + 15, signal)).bytes;
    const { size, type } = boxHeader(header);
    const boxSize = size === 0 ? total - offset : size;
    if (boxSize < 8) break;
    if (type === "moov") {
      if (boxSize > MAX_MOOV_BYTES) break;
      const moov = await driveRange(fileId, offset, offset + boxSize - 1, signal);
      const picture = mp4PictureFromMoov(moov.bytes);
      if (!picture) break;
      return { ...picture, byteSize: total };
    }
    offset += boxSize;
  }
  return fail(
    "DRIVE_VIDEO_UNREADABLE",
    "TNGO couldn't read this video's size. Export it as MP4 (H.264 or HEVC) and try again.",
  );
}
