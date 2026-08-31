import { apiError } from "./request";

export type ByteRange = { offset: number; length: number; end: number };

export function parseByteRange(value: string | null, size: number): ByteRange | null | "invalid" {
  if (!value) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match) return "invalid";
  const [, startText, endText] = match;
  if (!startText && !endText) return "invalid";

  if (!startText) {
    const suffixLength = Number(endText);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return "invalid";
    const length = Math.min(suffixLength, size);
    return { offset: size - length, length, end: size - 1 };
  }

  const offset = Number(startText);
  const requestedEnd = endText ? Number(endText) : size - 1;
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(requestedEnd) ||
    offset < 0 ||
    offset >= size ||
    requestedEnd < offset
  ) {
    return "invalid";
  }
  const end = Math.min(requestedEnd, size - 1);
  return { offset, length: end - offset + 1, end };
}

export async function serveR2Range(options: {
  request: Request;
  bucket: R2Bucket;
  storageKey: string;
  mimeType: string;
  includeBody: boolean;
  cacheControl?: string;
  headContentRange?: boolean;
  expectedEtag?: string;
}) {
  const head = await options.bucket.head(options.storageKey);
  if (!head) return apiError("MEDIA_NOT_FOUND", "The archived media object was not found.", 404);
  if (options.expectedEtag && head.etag !== options.expectedEtag) {
    return apiError("MEDIA_ARCHIVE_IDENTITY_CHANGED", "The archived media identity no longer matches its verified record.", 409);
  }
  const range = parseByteRange(options.request.headers.get("range"), head.size);
  if (range === "invalid") {
    return new Response(null, {
      status: 416,
      headers: {
        "accept-ranges": "bytes",
        "content-range": `bytes */${head.size}`,
        "cache-control": options.cacheControl ?? "private, no-store",
      },
    });
  }

  const headers = new Headers({
    "accept-ranges": "bytes",
    "cache-control": options.cacheControl ?? "private, no-store",
    "content-type": options.mimeType || "application/octet-stream",
    "content-length": String(range?.length ?? head.size),
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
  });
  if (head.httpEtag) headers.set("etag", head.httpEtag);
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.end}/${head.size}`);
  else if (!options.includeBody && options.headContentRange && head.size > 0) {
    headers.set("content-range", `bytes 0-${head.size - 1}/${head.size}`);
  }
  if (!options.includeBody) return new Response(null, { status: range ? 206 : 200, headers });

  const object = range
    ? await options.bucket.get(options.storageKey, { range: { offset: range.offset, length: range.length } })
    : await options.bucket.get(options.storageKey);
  if (!object) return apiError("MEDIA_NOT_FOUND", "The archived media object was not found.", 404);
  if (options.expectedEtag && object.etag !== options.expectedEtag) {
    return apiError("MEDIA_ARCHIVE_IDENTITY_CHANGED", "The archived media identity changed during delivery.", 409);
  }
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
