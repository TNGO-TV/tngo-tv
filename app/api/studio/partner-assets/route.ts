import { retainImage } from "../../../../lib/server/retained-image";
import { getD1 } from "../../../../db";
import { sha256Hex } from "../../../../lib/server/crypto";
import { apiError, requestId } from "../../../../lib/server/request";
import { getMediaBucket } from "../../../../lib/server/storage";
import { requireStudioOwner } from "../../../../lib/server/studio";

const MAX_PARTNER_ARTWORK_BYTES = 8 * 1024 * 1024;

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError("INVALID_FORM_DATA", "Upload one PNG, JPEG or WebP banner image.");
  }
  const supplied = form.get("file");
  if (!(supplied instanceof File)) {
    return apiError("PARTNER_ARTWORK_REQUIRED", "Choose one PNG, JPEG or WebP banner image.");
  }
  if (supplied.size <= 0 || supplied.size > MAX_PARTNER_ARTWORK_BYTES) {
    return apiError("INVALID_PARTNER_ARTWORK_SIZE", "Banner artwork must be no larger than 8 MiB.");
  }

  const bytes = await supplied.arrayBuffer();
  const detected = detectImage(new Uint8Array(bytes));
  if (!detected) {
    return apiError(
      "UNSUPPORTED_PARTNER_ARTWORK",
      "The uploaded bytes must be a real PNG, JPEG or WebP image. SVG, GIF and HTML are not accepted.",
    );
  }
  const suppliedMime = supplied.type.trim().toLowerCase();
  const normalizedSuppliedMime = suppliedMime === "image/jpg" ? "image/jpeg" : suppliedMime;
  if (normalizedSuppliedMime && normalizedSuppliedMime !== detected.mimeType) {
    return apiError(
      "PARTNER_ARTWORK_MIME_MISMATCH",
      "The image type does not match its uploaded bytes.",
    );
  }

  const sha256 = await sha256Hex(bytes);
  const assetId = `asset_partner_${sha256.slice(0, 32)}`;
  const storageKey = `first-party-partners/${auth.organizationId}/${sha256}.${detected.extension}`;
  const safeFilename = sanitizeFilename(supplied.name, detected.extension);
  const db = getD1();
  const existing = await db
    .prepare(
      `
      SELECT id, filename, mime_type AS mimeType, byte_size AS byteSize
      FROM media_assets
      WHERE id = ? AND organization_id = ?
        AND kind = 'partner_banner_image' AND status = 'ready'
      LIMIT 1
    `,
    )
    .bind(assetId, auth.organizationId)
    .first<{ id: string; filename: string; mimeType: string; byteSize: number }>();

  const bucket = getMediaBucket();
  try {
    await retainImage(bucket, {
      key: storageKey,
      bytes,
      byteSize: bytes.byteLength,
      sha256,
      mimeType: detected.mimeType,
      metadata: {
        organization: auth.organizationId,
        purpose: "first_party_partner_message",
        sha256,
      },
    });
  } catch {
    return apiError(
      "PARTNER_ORIGINAL_UNVERIFIED",
      "The retained artwork bytes could not be verified. No placement artwork was accepted.",
      409,
    );
  }

  if (!existing) {
    const now = new Date().toISOString();
    await db.batch([
      db
        .prepare(
          `
          INSERT OR IGNORE INTO media_assets
            (id, organization_id, kind, status, archive_provider, storage_key,
             filename, mime_type, byte_size, sha256, created_by, created_at, updated_at)
          VALUES (?, ?, 'partner_banner_image', 'ready', 'r2_owned', ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        )
        .bind(
          assetId,
          auth.organizationId,
          storageKey,
          safeFilename,
          detected.mimeType,
          bytes.byteLength,
          sha256,
          auth.actor,
          now,
          now,
        ),
      db
        .prepare(
          `
          INSERT INTO audit_events
            (id, organization_id, actor_email, action, entity_type, entity_id,
             request_id, payload_json, created_at)
          SELECT ?, ?, ?, 'partner_asset.uploaded', 'media_asset', ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM media_assets
            WHERE id = ? AND organization_id = ? AND created_at = ?
          )
        `,
        )
        .bind(
          `audit_${crypto.randomUUID()}`,
          auth.organizationId,
          auth.actor,
          assetId,
          requestId(request),
          JSON.stringify({
            filename: safeFilename,
            mimeType: detected.mimeType,
            byteSize: bytes.byteLength,
            sha256,
            width: detected.width,
            height: detected.height,
          }),
          now,
          assetId,
          auth.organizationId,
          now,
        ),
    ]);
  }

  return Response.json(
    {
      asset: {
        id: assetId,
        filename: existing?.filename ?? safeFilename,
        mimeType: existing?.mimeType ?? detected.mimeType,
        byteSize: Number(existing?.byteSize ?? bytes.byteLength),
        sha256,
        width: detected.width,
        height: detected.height,
        assetUrl: `/api/studio/partner-assets/${encodeURIComponent(assetId)}`,
      },
      replayed: Boolean(existing),
    },
    { status: existing ? 200 : 201, headers: { "cache-control": "private, no-store" } },
  );
}

function detectImage(bytes: Uint8Array) {
  const png = pngDimensions(bytes);
  if (png) return { mimeType: "image/png", extension: "png", ...png } as const;
  const jpeg = jpegDimensions(bytes);
  if (jpeg) return { mimeType: "image/jpeg", extension: "jpg", ...jpeg } as const;
  const webp = webpDimensions(bytes);
  if (webp) return { mimeType: "image/webp", extension: "webp", ...webp } as const;
  return null;
}

function pngDimensions(bytes: Uint8Array) {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 45 || signature.some((value, index) => bytes[index] !== value)) return null;
  let offset = 8;
  let width = 0;
  let height = 0;
  let firstChunk = true;
  while (offset + 12 <= bytes.length) {
    const length = readUint32Be(bytes, offset);
    const chunkEnd = offset + 12 + length;
    if (length > bytes.length || chunkEnd > bytes.length) return null;
    const type = ascii(bytes, offset + 4, 4);
    if (firstChunk && (type !== "IHDR" || length !== 13)) return null;
    if (type === "IHDR") {
      width = readUint32Be(bytes, offset + 8);
      height = readUint32Be(bytes, offset + 12);
    }
    if (type === "IEND") {
      return length === 0 && chunkEnd === bytes.length && validDimensions(width, height)
        ? { width, height }
        : null;
    }
    firstChunk = false;
    offset = chunkEnd;
  }
  return null;
}

function jpegDimensions(bytes: Uint8Array) {
  if (
    bytes.length < 64 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes.at(-2) !== 0xff ||
    bytes.at(-1) !== 0xd9
  ) {
    return null;
  }
  const startOfFrame = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ]);
  let offset = 2;
  let width = 0;
  let height = 0;
  while (offset < bytes.length - 2) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xda) return validDimensions(width, height) ? { width, height } : null;
    if (marker === 0xd9) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length - 2) return null;
    const segmentLength = readUint16Be(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length - 2) return null;
    if (startOfFrame.has(marker)) {
      if (segmentLength < 7) return null;
      height = readUint16Be(bytes, offset + 3);
      width = readUint16Be(bytes, offset + 5);
    }
    offset += segmentLength;
  }
  return null;
}

function webpDimensions(bytes: Uint8Array) {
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
  if (chunkType === "VP8X" && chunkLength >= 10) {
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
    width = 1 + bytes[21] + ((bytes[22] & 0x3f) << 8);
    height = 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10);
  }
  return validDimensions(width, height) ? { width, height } : null;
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

function sanitizeFilename(filename: string, extension: string) {
  const stem =
    filename
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100) || "partner-banner";
  return `${stem}.${extension}`;
}
