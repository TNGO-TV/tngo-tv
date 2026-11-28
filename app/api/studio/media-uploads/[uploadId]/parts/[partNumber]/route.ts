import { logError } from "../../../../../../../lib/server/log";
import { getD1 } from "../../../../../../../db";
import { uploadPartLength } from "../../../../../../../lib/domain/media-intake";
import { sha256Hex } from "../../../../../../../lib/server/crypto";
import { apiError } from "../../../../../../../lib/server/request";
import { getMediaBucket } from "../../../../../../../lib/server/storage";
import { requireBrandMediaUpload } from "../../../../../../../lib/server/brand-studio";

type RouteContext = { params: Promise<{ uploadId: string; partNumber: string }> };

export async function PUT(request: Request, context: RouteContext) {
  const { uploadId, partNumber: partNumberText } = await context.params;
  const access = await requireBrandMediaUpload(request, uploadId, "brand_editor", {
    sameOrigin: true,
  });
  if (access.response) return access.response;
  const auth = {
    actor: access.principal.actor,
    organizationId: access.principal.organizationId,
  };
  const partNumber = Number(partNumberText);
  if (!uploadId || uploadId.length > 100 || !Number.isSafeInteger(partNumber) || partNumber < 1) {
    return apiError("INVALID_UPLOAD_PART", "The upload part identifier is invalid.");
  }

  const db = getD1();
  const upload = await db
    .prepare(
      `
      SELECT id, storage_key AS storageKey, provider_upload_id AS providerUploadId,
             byte_size AS byteSize, part_size AS partSize, total_parts AS totalParts,
             status, expires_at AS expiresAt
      FROM media_uploads
      WHERE id = ? AND organization_id = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, auth.organizationId)
    .first<{
      id: string;
      storageKey: string;
      providerUploadId: string;
      byteSize: number;
      partSize: number;
      totalParts: number;
      status: string;
      expiresAt: string;
    }>();

  if (!upload) return apiError("UPLOAD_NOT_FOUND", "The media upload was not found.", 404);
  if (!new Set(["initiated", "uploading"]).has(upload.status)) {
    return apiError("UPLOAD_NOT_WRITABLE", "This media upload no longer accepts parts.", 409);
  }
  if (new Date(upload.expiresAt).getTime() <= Date.now()) {
    return apiError("UPLOAD_EXPIRED", "This upload session has expired.", 410);
  }
  if (partNumber > upload.totalParts) {
    return apiError("INVALID_UPLOAD_PART", "The part number exceeds the declared file size.");
  }

  const expectedLength = uploadPartLength(upload.byteSize, upload.partSize, partNumber);
  const contentLength = Number(request.headers.get("content-length"));
  if (!Number.isSafeInteger(contentLength) || contentLength !== expectedLength) {
    return apiError(
      "INVALID_PART_LENGTH",
      `Part ${partNumber} must contain exactly ${expectedLength} bytes.`,
      400,
    );
  }

  const bytes = await request.arrayBuffer();
  if (bytes.byteLength !== expectedLength) {
    return apiError("INVALID_PART_LENGTH", "The uploaded part ended before its declared length.");
  }
  const sha256 = await sha256Hex(bytes);

  const existing = await db
    .prepare(
      `
      SELECT etag, sha256, byte_size AS byteSize
      FROM media_upload_parts
      WHERE upload_id = ? AND part_number = ?
      LIMIT 1
    `,
    )
    .bind(uploadId, partNumber)
    .first<{ etag: string; sha256: string; byteSize: number }>();
  if (existing) {
    if (existing.sha256 !== sha256 || existing.byteSize !== bytes.byteLength) {
      return apiError(
        "UPLOAD_PART_CONFLICT",
        "This part number was already accepted with different bytes. Start a new upload session.",
        409,
      );
    }
    const totals = await db
      .prepare(
        `
        SELECT COALESCE(SUM(byte_size), 0) AS uploadedBytes
        FROM media_upload_parts WHERE upload_id = ?
      `,
      )
      .bind(uploadId)
      .first<{ uploadedBytes: number }>();
    return Response.json(
      {
        partNumber,
        etag: existing.etag,
        sha256,
        byteSize: existing.byteSize,
        uploadedBytes: Number(totals?.uploadedBytes ?? 0),
        replayed: true,
      },
      { headers: { "cache-control": "no-store" } },
    );
  }

  const claim = crypto.randomUUID();
  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const claimResult = await db
    .prepare(
      `
      UPDATE media_uploads
      SET active_part_number = ?, active_part_claim = ?, active_part_claimed_at = ?,
          status = 'uploading', updated_at = ?
      WHERE id = ? AND organization_id = ?
        AND status IN ('initiated', 'uploading')
        AND (
          active_part_number IS NULL OR
          (active_part_number > 0 AND active_part_claimed_at < ?)
        )
    `,
    )
    .bind(partNumber, claim, claimedAt, claimedAt, uploadId, auth.organizationId, staleBefore)
    .run();
  if (Number(claimResult.meta.changes ?? 0) === 0) {
    return apiError(
      "UPLOAD_PART_BUSY",
      "Another part is being accepted. Retry this part shortly.",
      409,
    );
  }

  try {
    const multipart = getMediaBucket().resumeMultipartUpload(
      upload.storageKey,
      upload.providerUploadId,
    );
    const uploadedPart = await multipart.uploadPart(partNumber, bytes);
    const now = new Date().toISOString();
    const renewed = await db
      .prepare(
        `
        UPDATE media_uploads SET active_part_claimed_at = ?, updated_at = ?
        WHERE id = ? AND organization_id = ? AND active_part_claim = ?
          AND active_part_number = ? AND status = 'uploading'
      `,
      )
      .bind(now, now, uploadId, auth.organizationId, claim, partNumber)
      .run();
    if (Number(renewed.meta.changes ?? 0) !== 1) {
      return apiError(
        "UPLOAD_PART_BUSY",
        "The part lease changed during transfer. Retry this part shortly.",
        409,
      );
    }

    const results = await db.batch([
      db
        .prepare(
          `
          INSERT INTO media_upload_parts
            (id, upload_id, part_number, etag, sha256, byte_size,
             uploaded_by, created_at, updated_at)
          SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM media_uploads
            WHERE id = ? AND organization_id = ? AND status = 'uploading'
              AND active_part_claim = ? AND active_part_number = ?
          )
        `,
        )
        .bind(
          `upload_part_${uploadId}_${partNumber}`,
          uploadId,
          partNumber,
          uploadedPart.etag,
          sha256,
          bytes.byteLength,
          auth.actor,
          now,
          now,
          uploadId,
          auth.organizationId,
          claim,
          partNumber,
        ),
      db
        .prepare(
          `
          UPDATE media_uploads
          SET uploaded_bytes = (
                SELECT COALESCE(SUM(byte_size), 0)
                FROM media_upload_parts WHERE upload_id = ?
              ),
              active_part_number = NULL, active_part_claim = NULL,
              active_part_claimed_at = NULL, failure_code = NULL,
              status = 'uploading', updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = ? AND active_part_claim = ?
            AND active_part_number = ? AND status = 'uploading'
        `,
        )
        .bind(uploadId, now, uploadId, auth.organizationId, claim, partNumber),
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      return apiError(
        "UPLOAD_PART_BUSY",
        "The part lease changed during transfer. Retry this part shortly.",
        409,
      );
    }

    const totals = await db
      .prepare(
        `
        SELECT uploaded_bytes AS uploadedBytes
        FROM media_uploads WHERE id = ?
      `,
      )
      .bind(uploadId)
      .first<{ uploadedBytes: number }>();

    return Response.json(
      {
        partNumber,
        etag: uploadedPart.etag,
        sha256,
        byteSize: bytes.byteLength,
        uploadedBytes: Number(totals?.uploadedBytes ?? 0),
      },
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (reason) {
    await db
      .prepare(
        `
        UPDATE media_uploads
        SET active_part_number = NULL, active_part_claim = NULL,
            active_part_claimed_at = NULL,
            failure_code = 'part_upload_failed', updated_at = ?
        WHERE id = ? AND active_part_claim = ?
      `,
      )
      .bind(new Date().toISOString(), uploadId, claim)
      .run();
    if (
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    ) {
      const context = { request, status: 500, jobId: uploadId };
      logError("studio.uploads.store-part", reason, context);
    }
    throw reason;
  }
}
