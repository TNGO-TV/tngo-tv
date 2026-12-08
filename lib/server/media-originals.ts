import { getD1 } from "../../db";
import { getMediaBucket } from "./storage";
import { sha256Hex } from "./crypto";
import { BrandStudioInputError } from "./brand-studio";
import { isAcceptedVideo, safeFilename, MEDIA_UPLOAD_MAX_BYTES } from "../domain/media-intake";

export type OriginalScope = {
  organizationId: string;
  kind: "channel" | "course";
  id: string;
  actor: string;
};
export type OriginalUpload = {
  id: string;
  organization_id: string;
  scope_kind: "channel" | "course";
  scope_id: string;
  actor: string;
  request_sha256: string;
  filename: string;
  mime_type: string;
  byte_size: number;
  client_fingerprint_sha256: string;
  storage_key: string;
  multipart_id: string | null;
  part_size: number;
  total_parts: number;
  status: string;
  object_etag: string | null;
  manifest_sha256: string | null;
  verified_at: string | null;
  expires_at: string;
};
export type OriginalReceipt = {
  original_id: string;
  organization_id: string;
  scope_kind: string;
  scope_id: string;
  actor: string;
  storage_key: string;
  object_etag: string;
  byte_size: number;
  filename: string;
  mime_type: string;
  checksum_algorithm: "sha256_part_manifest_v1";
  checksum: string;
  provenance: string;
  verified_at: string;
};
type Part = {
  part_number: number;
  byte_size: number;
  etag: string;
  sha256: string;
  verified_at: string | null;
};
export const ORIGINAL_PART_SIZE = 8 * 1024 * 1024;
function fail(code: string, message: string, status = 409): never {
  throw new BrandStudioInputError(code, message, status);
}
const now = () => new Date().toISOString();
export async function findOriginal(id: string, scope: OriginalScope) {
  return getD1()
    .prepare(
      "SELECT * FROM media_original_uploads WHERE id=? AND organization_id=? AND scope_kind=? AND scope_id=? AND actor=?",
    )
    .bind(id, scope.organizationId, scope.kind, scope.id, scope.actor)
    .first<OriginalUpload>();
}
async function requireOriginal(id: string, scope: OriginalScope) {
  const row = await findOriginal(id, scope);
  if (!row) fail("ORIGINAL_NOT_FOUND", "This original upload is unavailable.", 404);
  return row;
}
export async function originalView(row: OriginalUpload) {
  const parts = await getD1()
    .prepare(
      "SELECT part_number AS partNumber,byte_size AS byteSize,verified_at AS verifiedAt FROM media_original_parts WHERE original_id=? ORDER BY part_number",
    )
    .bind(row.id)
    .all();
  return {
    id: row.id,
    status: row.status,
    filename: row.filename,
    byteSize: row.byte_size,
    clientFingerprintSha256: row.client_fingerprint_sha256,
    partSize: row.part_size,
    totalParts: row.total_parts,
    uploadedParts: parts.results,
    verifiedAt: row.verified_at,
    integrity:
      row.status === "verified"
        ? { algorithm: "sha256_part_manifest_v1", checksum: row.manifest_sha256 }
        : null,
  };
}
export async function startOriginal(
  scope: OriginalScope,
  input: Record<string, unknown>,
  key: string,
) {
  const filename = safeFilename(typeof input.filename === "string" ? input.filename : "");
  const mimeType = typeof input.mimeType === "string" ? input.mimeType.toLowerCase() : "";
  const bytes = Number(input.byteSize);
  const fingerprint =
    typeof input.clientFingerprintSha256 === "string" ? input.clientFingerprintSha256 : "";
  if (
    !/^[a-zA-Z0-9_-]{16,128}$/.test(key) ||
    !isAcceptedVideo(filename, mimeType) ||
    !Number.isSafeInteger(bytes) ||
    bytes < 1 ||
    bytes > MEDIA_UPLOAD_MAX_BYTES ||
    !/^[a-f0-9]{64}$/.test(fingerprint)
  )
    fail("ORIGINAL_INPUT_INVALID", "Choose a valid original video and resumable upload key.", 400);
  const hash = await sha256Hex(
    JSON.stringify({
      scopeKind: scope.kind,
      scopeId: scope.id,
      filename,
      mimeType,
      bytes,
      fingerprint,
    }),
  );
  const db = getD1();
  const prior = await db
    .prepare(
      "SELECT * FROM media_original_uploads WHERE organization_id=? AND actor=? AND idempotency_key=?",
    )
    .bind(scope.organizationId, scope.actor, key)
    .first<OriginalUpload>();
  if (prior) {
    if (prior.request_sha256 !== hash)
      fail(
        "ORIGINAL_REQUEST_CONFLICT",
        "This original upload key belongs to different file details.",
      );
    if (prior.status === "provisioning")
      fail(
        "ORIGINAL_PROVISIONING_UNCONFIRMED",
        "The archive reservation is saved. Its storage connection needs recovery before another upload.",
        503,
      );
    if (prior.status !== "verified" && prior.expires_at <= now())
      fail("ORIGINAL_EXPIRED", "This original upload expired. Start a new private archive.", 410);
    return originalView(prior);
  }
  const id = `original_${crypto.randomUUID()}`;
  const timestamp = now();
  const expires = new Date(Date.now() + 7 * 86400000).toISOString();
  const storageKey = `originals/${scope.organizationId}/${id}/${filename}`;
  // Database reservation and quota precede R2. An ambiguous storage request never creates another upload on replay.
  await db
    .prepare(
      `INSERT OR IGNORE INTO media_original_uploads(id,organization_id,scope_kind,scope_id,actor,idempotency_key,request_sha256,
    filename,mime_type,byte_size,client_fingerprint_sha256,storage_key,part_size,total_parts,expires_at,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?
    WHERE (SELECT count(*) FROM media_original_uploads WHERE organization_id=? AND actor=? AND status IN ('provisioning','uploading','verifying') AND expires_at>?)<5
      AND (SELECT count(*) FROM media_original_uploads WHERE organization_id=? AND status IN ('provisioning','uploading','verifying') AND expires_at>?)<10
      AND (SELECT coalesce(sum(byte_size),0) FROM media_original_uploads WHERE organization_id=? AND created_at>?) + ? <= 107374182400`,
    )
    .bind(
      id,
      scope.organizationId,
      scope.kind,
      scope.id,
      scope.actor,
      key,
      hash,
      filename,
      mimeType,
      bytes,
      fingerprint,
      storageKey,
      ORIGINAL_PART_SIZE,
      Math.ceil(bytes / ORIGINAL_PART_SIZE),
      expires,
      timestamp,
      timestamp,
      scope.organizationId,
      scope.actor,
      timestamp,
      scope.organizationId,
      timestamp,
      scope.organizationId,
      new Date(Date.now() - 86400000).toISOString(),
      bytes,
    )
    .run();
  const row = await findOriginal(id, scope);
  if (!row) {
    const raced = await db
      .prepare(
        "SELECT * FROM media_original_uploads WHERE organization_id=? AND actor=? AND idempotency_key=?",
      )
      .bind(scope.organizationId, scope.actor, key)
      .first<OriginalUpload>();
    if (raced) {
      if (raced.request_sha256 !== hash)
        fail(
          "ORIGINAL_REQUEST_CONFLICT",
          "This original upload key belongs to different file details.",
        );
      if (raced.status === "provisioning")
        fail(
          "ORIGINAL_PROVISIONING_UNCONFIRMED",
          "The archive reservation is saved. Check this upload again shortly.",
          503,
        );
      return originalView(raced);
    }
    fail(
      "ORIGINAL_UPLOAD_LIMIT",
      "The original archive limit is reached. Complete an active transfer before starting another.",
      429,
    );
  }
  const multipart = await getMediaBucket().createMultipartUpload(storageKey, {
    httpMetadata: { contentType: mimeType },
    customMetadata: {
      organization: scope.organizationId,
      original: id,
      scopeKind: scope.kind,
      scopeId: scope.id,
    },
  });
  await db
    .prepare(
      "UPDATE media_original_uploads SET multipart_id=?,status='uploading',updated_at=? WHERE id=? AND status='provisioning'",
    )
    .bind(multipart.uploadId, now(), id)
    .run();
  return originalView(await requireOriginal(id, scope));
}
async function withLease<T>(row: OriginalUpload, operation: (token: string) => Promise<T>) {
  const token = crypto.randomUUID();
  const timestamp = now();
  const result = await getD1()
    .prepare(
      "UPDATE media_original_uploads SET lease_token=?,lease_until=? WHERE id=? AND (lease_token IS NULL OR lease_until<?)",
    )
    .bind(token, new Date(Date.now() + 15 * 60000).toISOString(), row.id, timestamp)
    .run();
  // D1 counts rows written by triggers (watch_revision_*), so one target row can report 2.
  if (Number(result.meta.changes) < 1)
    fail("ORIGINAL_BUSY", "This original is being checked. Retry shortly.");
  try {
    return await operation(token);
  } finally {
    await getD1()
      .prepare(
        "UPDATE media_original_uploads SET lease_token=NULL,lease_until=NULL WHERE id=? AND lease_token=?",
      )
      .bind(row.id, token)
      .run();
  }
}
export async function uploadOriginalPart(
  id: string,
  scope: OriginalScope,
  part: number,
  request: Request,
) {
  const row = await requireOriginal(id, scope);
  if (row.status !== "uploading" || !row.multipart_id || row.expires_at <= now())
    fail("ORIGINAL_NOT_WRITABLE", "This original no longer accepts parts.");
  const length = Math.min(row.part_size, row.byte_size - (part - 1) * row.part_size);
  if (
    !Number.isSafeInteger(part) ||
    part < 1 ||
    part > row.total_parts ||
    Number(request.headers.get("content-length")) !== length
  )
    fail("ORIGINAL_PART_LENGTH", "The original part length does not match.", 400);
  // Bound reads even if a client lies about Content-Length.
  if (!request.body) fail("ORIGINAL_PART_LENGTH", "Original bytes are required.", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.byteLength;
      if (total > length) {
        await reader.cancel();
        fail("ORIGINAL_PART_LENGTH", "Too many original bytes.", 413);
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
  }
  if (total !== length) fail("ORIGINAL_PART_LENGTH", "Original bytes ended early.", 400);
  const bytes = new Uint8Array(total);
  let cursor = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return storeOriginalPart(row, id, scope, part, bytes);
}
/** Stores one part's bytes. The byte count must equal the part's expected length. */
export async function uploadOriginalPartBytes(
  id: string,
  scope: OriginalScope,
  part: number,
  bytes: Uint8Array,
) {
  const row = await requireOriginal(id, scope);
  if (row.status !== "uploading" || !row.multipart_id || row.expires_at <= now())
    fail("ORIGINAL_NOT_WRITABLE", "This original no longer accepts parts.");
  const length = Math.min(row.part_size, row.byte_size - (part - 1) * row.part_size);
  if (
    !Number.isSafeInteger(part) ||
    part < 1 ||
    part > row.total_parts ||
    bytes.byteLength !== length
  )
    fail("ORIGINAL_PART_LENGTH", "The original part length does not match.", 400);
  return storeOriginalPart(row, id, scope, part, bytes);
}
async function storeOriginalPart(
  row: OriginalUpload,
  id: string,
  scope: OriginalScope,
  part: number,
  bytes: Uint8Array,
) {
  const length = bytes.byteLength;
  const checksum = await sha256Hex(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
  );
  return withLease(row, async (token) => {
    const current = await requireOriginal(id, scope);
    if (current.status !== "uploading")
      fail("ORIGINAL_NOT_WRITABLE", "This original no longer accepts parts.");
    const existing = await getD1()
      .prepare("SELECT * FROM media_original_parts WHERE original_id=? AND part_number=?")
      .bind(id, part)
      .first<Part>();
    if (existing) {
      if (existing.sha256 !== checksum || existing.byte_size !== length)
        fail(
          "ORIGINAL_PART_CONFLICT",
          "Different original bytes were already accepted for this part.",
        );
      return { partNumber: part, replayed: true };
    }
    const uploaded = await getMediaBucket()
      .resumeMultipartUpload(row.storage_key, row.multipart_id!)
      .uploadPart(part, bytes);
    const result = await getD1()
      .prepare(
        `INSERT INTO media_original_parts(original_id,part_number,byte_size,etag,sha256)
      SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM media_original_uploads WHERE id=? AND lease_token=? AND status='uploading')`,
      )
      .bind(id, part, length, uploaded.etag, checksum, id, token)
      .run();
    // D1 counts rows written by triggers (watch_revision_*), so one target row can report 2.
    if (Number(result.meta.changes) < 1)
      fail("ORIGINAL_BUSY", "This upload changed. Retry its current part.");
    return { partNumber: part, replayed: false };
  });
}
function objectMatches(row: OriginalUpload, head: R2Object | null, etag?: string | null) {
  return (
    !!head &&
    head.size === row.byte_size &&
    (!etag || head.etag === etag) &&
    head.customMetadata?.organization === row.organization_id &&
    head.customMetadata?.original === row.id &&
    head.customMetadata?.scopeKind === row.scope_kind &&
    head.customMetadata?.scopeId === row.scope_id
  );
}
export async function verifyOriginal(id: string, scope: OriginalScope) {
  const row = await requireOriginal(id, scope);
  if (row.status === "verified") {
    await requireOriginalReceipt(id, scope, { byteSize: row.byte_size, filename: row.filename });
    return originalView(row);
  }
  if (
    !["uploading", "verifying"].includes(row.status) ||
    !row.multipart_id ||
    row.expires_at <= now()
  )
    fail("ORIGINAL_NOT_VERIFIABLE", "This original cannot be verified.");
  return withLease(row, async (token) => {
    const db = getD1();
    const bucket = getMediaBucket();
    const parts = (
      await db
        .prepare("SELECT * FROM media_original_parts WHERE original_id=? ORDER BY part_number")
        .bind(id)
        .all<Part>()
    ).results;
    if (
      parts.length !== row.total_parts ||
      parts.some((p, i) => p.part_number !== i + 1) ||
      parts.reduce((n, p) => n + p.byte_size, 0) !== row.byte_size
    )
      fail("ORIGINAL_INCOMPLETE", "Upload every original part before verification.");
    let head = await bucket.head(row.storage_key);
    if (!head) {
      if (row.status !== "uploading")
        fail("ORIGINAL_OBJECT_MISSING", "The retained original is missing.");
      // Completing the same multipart request can be ambiguous; replay checks exact object metadata before any retry.
      head = await bucket
        .resumeMultipartUpload(row.storage_key, row.multipart_id!)
        .complete(parts.map((p) => ({ partNumber: p.part_number, etag: p.etag })));
      // R2's complete() reply omits customMetadata, so read the stored object back before matching.
      head = (await bucket.head(row.storage_key)) ?? head;
    }
    if (!objectMatches(row, head, row.object_etag))
      fail(
        "ORIGINAL_OBJECT_MISMATCH",
        "The retained original no longer matches its archive record.",
      );
    const etag = head.etag;
    await db
      .prepare(
        "UPDATE media_original_uploads SET status='verifying',object_etag=?,updated_at=? WHERE id=? AND lease_token=? AND status IN ('uploading','verifying')",
      )
      .bind(etag, now(), id, token)
      .run();
    const pending = parts.filter((p) => !p.verified_at).slice(0, 3);
    for (const part of pending) {
      const object = await bucket.get(row.storage_key, {
        range: { offset: (part.part_number - 1) * row.part_size, length: part.byte_size },
        onlyIf: { etagMatches: etag },
      });
      if (!object || !("body" in object) || object.etag !== etag)
        fail("ORIGINAL_OBJECT_MISMATCH", "The retained original changed during verification.");
      const bytes = await object.arrayBuffer();
      if (bytes.byteLength !== part.byte_size || (await sha256Hex(bytes)) !== part.sha256) {
        await db
          .prepare(
            "UPDATE media_original_uploads SET status='quarantined',updated_at=? WHERE id=? AND lease_token=?",
          )
          .bind(now(), id, token)
          .run();
        fail(
          "ORIGINAL_CHECKSUM_MISMATCH",
          "Original integrity verification failed. The archive is quarantined.",
        );
      }
      await db
        .prepare(
          `UPDATE media_original_parts SET verified_at=? WHERE original_id=? AND part_number=? AND verified_at IS NULL
        AND EXISTS(SELECT 1 FROM media_original_uploads WHERE id=? AND lease_token=? AND object_etag=?)`,
        )
        .bind(now(), id, part.part_number, id, token, etag)
        .run();
    }
    const remaining = await db
      .prepare(
        "SELECT count(*) AS n FROM media_original_parts WHERE original_id=? AND verified_at IS NULL",
      )
      .bind(id)
      .first<{ n: number }>();
    if (Number(remaining?.n) !== 0) return originalView(await requireOriginal(id, scope));
    if (!objectMatches(row, await bucket.head(row.storage_key), etag))
      fail("ORIGINAL_OBJECT_MISMATCH", "The retained original changed before final verification.");
    const manifest = await sha256Hex(
      JSON.stringify({
        algorithm: "sha256_part_manifest_v1",
        byteSize: row.byte_size,
        partSize: row.part_size,
        parts: parts.map((p) => ({
          partNumber: p.part_number,
          byteSize: p.byte_size,
          sha256: p.sha256,
        })),
      }),
    );
    const verifiedAt = now();
    await db.batch([
      db
        .prepare(
          "UPDATE media_original_uploads SET status='verified',manifest_sha256=?,verified_at=?,updated_at=? WHERE id=? AND lease_token=? AND status='verifying' AND object_etag=?",
        )
        .bind(manifest, verifiedAt, verifiedAt, id, token, etag),
      db
        .prepare(
          `INSERT OR IGNORE INTO media_original_receipts(original_id,organization_id,scope_kind,scope_id,actor,storage_key,object_etag,byte_size,filename,mime_type,checksum_algorithm,checksum,provenance,verified_at)
        SELECT id,organization_id,scope_kind,scope_id,actor,storage_key,object_etag,byte_size,filename,mime_type,'sha256_part_manifest_v1',manifest_sha256,'authenticated_browser_original',verified_at
        FROM media_original_uploads WHERE id=? AND lease_token=? AND status='verified'`,
        )
        .bind(id, token),
    ]);
    const completed = await requireOriginal(id, scope);
    if (completed.status !== "verified")
      fail("ORIGINAL_BUSY", "The verification lease changed. Check this original again.");
    return originalView(completed);
  });
}
export async function requireOriginalReceipt(
  id: unknown,
  scope: OriginalScope,
  expected: { byteSize: number; filename: string; fingerprint?: string },
) {
  if (typeof id !== "string" || !/^original_[a-f0-9-]{36}$/.test(id))
    fail("ORIGINAL_REQUIRED", "Retain and verify the original video before processing.");
  const receipt = await getD1()
    .prepare(
      `SELECT r.* FROM media_original_receipts r JOIN media_original_uploads u ON u.id=r.original_id
    WHERE r.original_id=? AND r.organization_id=? AND r.scope_kind=? AND r.scope_id=? AND r.actor=? AND u.status='verified'
      AND (? IS NULL OR u.client_fingerprint_sha256=?)`,
    )
    .bind(
      id,
      scope.organizationId,
      scope.kind,
      scope.id,
      scope.actor,
      expected.fingerprint ?? null,
      expected.fingerprint ?? null,
    )
    .first<OriginalReceipt>();
  if (
    !receipt ||
    receipt.byte_size !== expected.byteSize ||
    receipt.filename !== safeFilename(expected.filename)
  )
    fail(
      "ORIGINAL_REQUIRED",
      "A matching verified original in this workspace is required before processing.",
    );
  const head = await getMediaBucket().head(receipt.storage_key);
  if (
    !head ||
    head.etag !== receipt.object_etag ||
    head.size !== receipt.byte_size ||
    head.customMetadata?.original !== id ||
    head.customMetadata?.organization !== scope.organizationId ||
    head.customMetadata?.scopeKind !== scope.kind ||
    head.customMetadata?.scopeId !== scope.id
  )
    fail(
      "ORIGINAL_OBJECT_MISSING",
      "The independently retained original is missing or changed. Processing cannot start.",
    );
  return receipt;
}
