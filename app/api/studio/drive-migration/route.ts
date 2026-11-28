import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import {
  FOUNDING_DRIVE_CONNECTION_ID,
  FOUNDING_DRIVE_CANONICAL_COUNT,
  FOUNDING_DRIVE_MANIFEST_SHA256,
  FOUNDING_DRIVE_PENDING_BYTES,
  FOUNDING_DRIVE_PENDING_COUNT,
  FOUNDING_DRIVE_RUN_ID,
  driveTransferContentCategory,
  foundingDriveCanonicalItems,
  safeDriveSourceFilename,
} from "../../../../lib/domain/founding-drive-transfer";
import { uploadPartLength } from "../../../../lib/domain/media-intake";
import { mediaOrientation } from "../../../../lib/domain/drive-intake";
import { launchManufacturerById } from "../../../../lib/domain/manufacturer-channels";
import { sha256Hex } from "../../../../lib/server/crypto";
import {
  assertDriveMetadataMatches,
  currentGoogleDriveAccessToken,
  driveSourceSnapshotSha256,
  foundingDrivePreflight,
  markGoogleDriveConnectionForReauthorization,
  migrationErrorDetails,
} from "../../../../lib/server/drive-migration";
import { driveTransferSecretConfigured } from "../../../../lib/server/drive-transfer-secret";
import {
  GoogleDriveTransferError,
  googleDriveOauthConfigured,
  readGoogleDriveMetadata,
  readGoogleDriveRange,
} from "../../../../lib/server/google-drive-transfer";
import { apiError, requestId } from "../../../../lib/server/request";
import { getMediaBucket } from "../../../../lib/server/storage";
import { requireStudioOwner } from "../../../../lib/server/studio";
import { readBoundedJson } from "../../../../lib/server/brand-studio";
import { POST as createMediaUpload } from "../media-uploads/route";
import { PUT as acceptMediaPart } from "../media-uploads/[uploadId]/parts/[partNumber]/route";
import { POST as completeMediaUpload } from "../media-uploads/[uploadId]/complete/route";
import { POST as verifyMediaArchive } from "../media-uploads/[uploadId]/verify-archive/route";
import { POST as attachMediaArchive } from "../official-channel-media/[mediaId]/attach-upload/route";

type MigrationAction = "start" | "advance" | "pause" | "resume" | "retry";
type ActionRequest = { action?: MigrationAction; expectedVersion?: number };

type TransferItem = {
  id: string;
  runId: string;
  mediaId: string;
  channelId: string;
  brandName: string;
  sourceFileId: string;
  sourcePath: string;
  sourceFilename: string;
  title: string;
  mimeType: string;
  byteSize: number;
  sourceSnapshotSha256: string | null;
  sourceRevisionId: string | null;
  sourceContentSha256: string | null;
  uploadId: string | null;
  status: string;
  uploadStatus: string | null;
  uploadAssetId: string | null;
  uploadedBytes: number | null;
  partSize: number | null;
  totalParts: number | null;
  storageKey: string | null;
  assetSha256: string | null;
  itemSha256: string | null;
  archiveObjectVersion: string | null;
  archiveManifestSha256: string | null;
  archiveEtag: string | null;
  integrityManifestSha256: string | null;
  archiveVerificationStatus: string | null;
  archiveAssetId: string | null;
  processingStatus: string | null;
  collection: string;
  synopsis: string;
  attemptCount: number;
};

type SnapshotItemRow = {
  id: string;
  channelId: string;
  channelSlug: string;
  channelName: string;
  title: string;
  byteSize: number;
  status: string;
  attempts: number;
  retryable: number;
  errorCode: string | null;
  fullHashVerified: number;
  transferredBytes: number;
  totalParts: number | null;
  uploadStatus: string | null;
  archiveVerificationStatus: string | null;
  archiveAttached: number;
};

const nonRetryableCodes = new Set([
  "DRIVE_CANONICAL_SELECTION_DRIFT",
  "DRIVE_CANONICAL_IDENTITY_DRIFT",
  "DRIVE_PENDING_SELECTION_DRIFT",
  "DRIVE_SOURCE_PERMANENTLY_EXCLUDED",
  "DRIVE_SOURCE_IDENTITY_MISMATCH",
  "DRIVE_SOURCE_CHECKSUM_UNAVAILABLE",
  "DRIVE_SOURCE_NOT_FOUND",
  "DRIVE_SOURCE_NOT_DOWNLOADABLE",
  "DRIVE_RANGE_IDENTITY_MISMATCH",
  "DRIVE_RANGE_LENGTH_MISMATCH",
  "DRIVE_UPLOAD_PART_MANIFEST_INVALID",
  "ARCHIVE_INTEGRITY_QUARANTINED",
  "PROVIDER_UPLOAD_MISSING",
  "ARCHIVE_FULL_HASH_MISMATCH",
]);

const driveReauthorizationCodes = new Set([
  "DRIVE_REAUTHORIZATION_REQUIRED",
  "DRIVE_CONNECTION_REQUIRED",
  "DRIVE_TOKEN_INVALID",
  "DRIVE_TOKEN_OPEN_FAILED",
]);

const driveTransferStartItemsSql = `
  WITH pending_items AS (
    SELECT value FROM json_each(?)
  )
  INSERT INTO drive_transfer_items
    (id, run_id, organization_id, media_id, channel_id, source_file_id,
     source_path, source_filename, mime_type, byte_size, status,
     transferred_bytes, hashed_parts, hashed_bytes, attempt_count,
     retryable, created_at, updated_at)
  SELECT
    CAST(json_extract(value, '$.id') AS TEXT),
    ?,
    'org_tngo',
    CAST(json_extract(value, '$.mediaId') AS TEXT),
    CAST(json_extract(value, '$.channelId') AS TEXT),
    CAST(json_extract(value, '$.sourceFileId') AS TEXT),
    CAST(json_extract(value, '$.sourcePath') AS TEXT),
    CAST(json_extract(value, '$.sourceFilename') AS TEXT),
    CAST(json_extract(value, '$.mimeType') AS TEXT),
    CAST(json_extract(value, '$.byteSize') AS INTEGER),
    'waiting', 0, 0, 0, 0, 1, ?, ?
  FROM pending_items
`;

export async function GET(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    return Response.json(await migrationSnapshot(), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (reason) {
    const failure = migrationErrorDetails(reason);
    if (
      failure.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.drive-migration.get", reason, { request, status: failure.status });
    return apiError(failure.code, failure.message, failure.status);
  }
}

export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  let payload: ActionRequest;
  try {
    payload = await readBoundedJson<ActionRequest>(request);
  } catch {
    return apiError("DRIVE_TRANSFER_ACTION_INVALID", "Choose a valid private-transfer action.");
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    Array.isArray(payload) ||
    !payload.action ||
    !new Set<MigrationAction>(["start", "advance", "pause", "resume", "retry"]).has(payload.action)
  ) {
    return apiError("DRIVE_TRANSFER_ACTION_INVALID", "Choose a valid private-transfer action.");
  }

  try {
    if (payload.action === "start") await startMigration(request, auth.actor);
    if (payload.action === "pause")
      await transitionRun("running", "paused", auth.actor, payload.expectedVersion);
    if (payload.action === "resume")
      await transitionRun("paused", "running", auth.actor, payload.expectedVersion);
    if (payload.action === "retry")
      await retryFailedItems(request, auth.actor, payload.expectedVersion);
    if (payload.action === "advance") await advanceMigration(request, auth.actor);
    return Response.json(await migrationSnapshot(), {
      headers: { "cache-control": "private, no-store" },
    });
  } catch (reason) {
    const failure = migrationErrorDetails(reason);
    if (
      failure.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.drive-migration.post", reason, { request, status: failure.status });
    return apiError(failure.code, failure.message, failure.status);
  }
}

async function startMigration(request: Request, actor: string) {
  if (!googleDriveOauthConfigured() || !driveTransferSecretConfigured()) {
    throw new GoogleDriveTransferError(
      "DRIVE_OAUTH_NOT_CONFIGURED",
      "The private read-only Drive connection is awaiting its secure OAuth configuration.",
      503,
    );
  }
  await currentGoogleDriveAccessToken(actor);
  const db = getD1();
  const existing = await db
    .prepare(`SELECT status, version FROM drive_transfer_runs WHERE id = ? LIMIT 1`)
    .bind(FOUNDING_DRIVE_RUN_ID)
    .first<{ status: string; version: number }>();
  if (existing) {
    if (existing.status === "ready" || existing.status === "paused") {
      await transitionRun(existing.status, "running", actor, Number(existing.version));
    }
    return;
  }

  const preflight = await foundingDrivePreflight();
  const now = new Date().toISOString();
  const transferRequestId = requestId(request);
  const pendingItemsJson = JSON.stringify(
    preflight.pending.map((item) => ({
      id: `drive_item_${item.id.replace(/^official_media_/, "")}`,
      mediaId: item.id,
      channelId: item.channelId,
      sourceFileId: item.sourceFileId,
      sourcePath: item.sourcePath,
      sourceFilename: safeDriveSourceFilename(item.sourcePath),
      mimeType: item.mimeType,
      byteSize: Number(item.byteSize),
    })),
  );
  const statements: D1PreparedStatement[] = [
    db
      .prepare(
        `
        INSERT INTO drive_transfer_runs
          (id, organization_id, manifest_sha256, status, total_items, total_bytes,
           automatic_publish, automatic_syndication, version, started_by,
           started_at, last_checkpoint_at, created_at, updated_at)
        VALUES (?, 'org_tngo', ?, 'running', ?, ?, 0, 0, 1, ?, ?, ?, ?, ?)
      `,
      )
      .bind(
        FOUNDING_DRIVE_RUN_ID,
        FOUNDING_DRIVE_MANIFEST_SHA256,
        FOUNDING_DRIVE_PENDING_COUNT,
        FOUNDING_DRIVE_PENDING_BYTES,
        actor,
        now,
        now,
        now,
        now,
      ),
    db.prepare(driveTransferStartItemsSql).bind(pendingItemsJson, FOUNDING_DRIVE_RUN_ID, now, now),
  ];
  statements.push(
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        VALUES (?, 'org_tngo', ?, 'drive_transfer.started', 'drive_transfer_run',
                ?, ?, ?, ?)
      `,
      )
      .bind(
        `audit_${FOUNDING_DRIVE_RUN_ID}_started`,
        actor,
        FOUNDING_DRIVE_RUN_ID,
        transferRequestId,
        JSON.stringify({
          totalItems: FOUNDING_DRIVE_PENDING_COUNT,
          totalBytes: FOUNDING_DRIVE_PENDING_BYTES,
          sourceAccess: "read_only",
          archive: "private_r2",
          automaticPublish: false,
          automaticSyndication: false,
        }),
        now,
      ),
  );
  try {
    await db.batch(statements);
  } catch (reason) {
    let winner: { id: string } | null = null;
    try {
      winner = await db
        .prepare(`SELECT id FROM drive_transfer_runs WHERE id = ? LIMIT 1`)
        .bind(FOUNDING_DRIVE_RUN_ID)
        .first<{ id: string }>();
    } catch (lookupError) {
      if (
        !request.signal.aborted &&
        !(
          lookupError instanceof Error &&
          (lookupError.name === "AbortError" || lookupError.name === "SyntaxError")
        )
      )
        logError("studio.drive.lookup-ledger", lookupError, { request });
      throw reason;
    }
    if (!winner) throw reason;
  }
}

async function transitionRun(
  fromStatus: string,
  toStatus: "paused" | "running",
  actor: string,
  expectedVersion?: number,
) {
  const db = getD1();
  const now = new Date().toISOString();
  const eligibleRunSql = `
    WHERE id = ? AND organization_id = 'org_tngo' AND status = ?
      AND (? IS NULL OR version = ?)
      AND (? <> 'running' OR (
        EXISTS (
          SELECT 1 FROM drive_transfer_connections
          WHERE id = ? AND organization_id = 'org_tngo' AND status = 'connected'
        )
        AND NOT EXISTS (
          SELECT 1 FROM drive_transfer_items
          WHERE run_id = drive_transfer_runs.id AND organization_id = 'org_tngo'
            AND status = 'failed'
        )
      ))
  `;
  const eligibility = [
    FOUNDING_DRIVE_RUN_ID,
    fromStatus,
    expectedVersion ?? null,
    expectedVersion ?? null,
    toStatus,
    FOUNDING_DRIVE_CONNECTION_ID,
  ];
  // Check eligibility for both writes inside one transaction. An audit failure
  // must leave the run unchanged; a stale request must not create an audit.
  const results = await db.batch([
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, 'org_tngo', ?, ?, 'drive_transfer_run', id, ?, '{}', ?
        FROM drive_transfer_runs
        ${eligibleRunSql}
      `,
      )
      .bind(
        `audit_${FOUNDING_DRIVE_RUN_ID}_${toStatus}_${crypto.randomUUID()}`,
        actor,
        `drive_transfer.${toStatus}`,
        `drive-transfer:${crypto.randomUUID()}`,
        now,
        ...eligibility,
      ),
    db
      .prepare(
        `
        UPDATE drive_transfer_runs
        SET status = ?, paused_at = CASE WHEN ? = 'paused' THEN ? ELSE NULL END,
            updated_at = ?, last_checkpoint_at = ?, version = version + 1
        ${eligibleRunSql}
      `,
      )
      .bind(toStatus, toStatus, now, now, now, ...eligibility),
  ]);
  if (Number(results[1].meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_TRANSFER_VERSION_CONFLICT",
      "The transfer state changed in another operation. Refresh and try again.",
      409,
    );
  }
}

async function retryFailedItems(request: Request, actor: string, expectedVersion?: number) {
  const db = getD1();
  const run = await db
    .prepare(`SELECT status, version FROM drive_transfer_runs WHERE id = ? LIMIT 1`)
    .bind(FOUNDING_DRIVE_RUN_ID)
    .first<{ status: string; version: number }>();
  if (
    !run ||
    !new Set(["completed_with_errors", "paused"]).has(run.status) ||
    (expectedVersion !== undefined && Number(run.version) !== expectedVersion)
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_TRANSFER_VERSION_CONFLICT",
      "The transfer state changed in another operation. Refresh and try again.",
      409,
    );
  }
  await currentGoogleDriveAccessToken(actor);
  const now = new Date().toISOString();
  const auditId = `audit_${FOUNDING_DRIVE_RUN_ID}_retry_${crypto.randomUUID()}`;
  // Authorize this request inside the transaction. The unique audit gates both
  // updates, so a concurrent loser cannot reuse another retry's resulting version.
  const retried = await db.batch([
    db
      .prepare(
        `
        INSERT INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, 'org_tngo', ?, 'drive_transfer.retry_started',
               'drive_transfer_run', id, ?, '{}', ?
        FROM drive_transfer_runs
        WHERE id = ? AND organization_id = 'org_tngo' AND version = ?
          AND status IN ('completed_with_errors', 'paused')
          AND EXISTS (
            SELECT 1 FROM drive_transfer_connections
            WHERE id = ? AND organization_id = 'org_tngo' AND status = 'connected'
          )
          AND EXISTS (
            SELECT 1 FROM drive_transfer_items
            WHERE run_id = drive_transfer_runs.id AND organization_id = 'org_tngo'
              AND status = 'failed' AND retryable = 1
          )
      `,
      )
      .bind(
        auditId,
        actor,
        requestId(request),
        now,
        FOUNDING_DRIVE_RUN_ID,
        run.version,
        FOUNDING_DRIVE_CONNECTION_ID,
      ),
    db
      .prepare(
        `
        UPDATE drive_transfer_items
        SET status = CASE
              WHEN upload_id IS NOT NULL THEN 'transferring'
              WHEN last_error_code = 'DRIVE_SOURCE_PREFLIGHT_CONFLICT' THEN 'waiting'
              WHEN source_snapshot_sha256 IS NOT NULL
                AND source_revision_id IS NOT NULL
                AND source_content_sha256 IS NOT NULL THEN 'preflighted'
              ELSE 'waiting' END,
            retryable = 1, last_error_code = NULL, lease_token = NULL,
            lease_claimed_at = NULL, updated_at = ?
        WHERE run_id = ? AND organization_id = 'org_tngo'
          AND status = 'failed' AND retryable = 1
          AND EXISTS (SELECT 1 FROM audit_events WHERE id = ?)
      `,
      )
      .bind(now, FOUNDING_DRIVE_RUN_ID, auditId),
    db
      .prepare(
        `
        UPDATE drive_transfer_runs
        SET status = 'running', paused_at = NULL, completed_at = NULL,
            updated_at = ?, last_checkpoint_at = ?, version = version + 1
        WHERE id = ? AND organization_id = 'org_tngo' AND version = ?
          AND EXISTS (SELECT 1 FROM audit_events WHERE id = ?)
      `,
      )
      .bind(now, now, FOUNDING_DRIVE_RUN_ID, run.version, auditId),
  ]);
  if (Number(retried[2]?.meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_TRANSFER_VERSION_CONFLICT",
      "The transfer changed while retrying failed films.",
      409,
    );
  }
}

async function advanceMigration(request: Request, actor: string) {
  const db = getD1();
  const run = await db
    .prepare(`SELECT status FROM drive_transfer_runs WHERE id = ? LIMIT 1`)
    .bind(FOUNDING_DRIVE_RUN_ID)
    .first<{ status: string }>();
  if (!run) {
    throw new GoogleDriveTransferError(
      "DRIVE_TRANSFER_NOT_STARTED",
      "Start the private founding-library transfer first.",
      409,
    );
  }
  if (run.status !== "running") return;

  const preflight = await db
    .prepare(
      `
      SELECT SUM(CASE WHEN status = 'waiting' THEN 1 ELSE 0 END) AS waiting,
             SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
             SUM(CASE WHEN upload_id IS NOT NULL THEN 1 ELSE 0 END) AS initialized,
             SUM(CASE WHEN source_snapshot_sha256 IS NULL
                        OR source_revision_id IS NULL
                        OR source_content_sha256 IS NULL THEN 1 ELSE 0 END) AS unpinned
      FROM drive_transfer_items
      WHERE run_id = ?
    `,
    )
    .bind(FOUNDING_DRIVE_RUN_ID)
    .first<{ waiting: number; failed: number; initialized: number; unpinned: number }>();
  const waitingForPreflight = Number(preflight?.waiting ?? 0);
  const failedBeforeFirstUpload =
    Number(preflight?.initialized ?? 0) === 0 && Number(preflight?.failed ?? 0) > 0;
  if (
    waitingForPreflight === 0 &&
    (Number(preflight?.unpinned ?? 0) > 0 || failedBeforeFirstUpload)
  ) {
    const now = new Date().toISOString();
    await db
      .prepare(
        `
        UPDATE drive_transfer_runs
        SET status = 'completed_with_errors', completed_at = ?,
            last_checkpoint_at = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND status = 'running'
          AND NOT EXISTS (
            SELECT 1 FROM drive_transfer_items
            WHERE run_id = drive_transfer_runs.id AND status = 'waiting'
          )
          AND (
            EXISTS (
              SELECT 1 FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id
                AND (source_snapshot_sha256 IS NULL OR source_revision_id IS NULL OR source_content_sha256 IS NULL)
            )
            OR (
              NOT EXISTS (
                SELECT 1 FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id AND upload_id IS NOT NULL
              )
              AND EXISTS (
                SELECT 1 FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id AND status = 'failed'
              )
            )
          )
      `,
      )
      .bind(now, now, now, FOUNDING_DRIVE_RUN_ID)
      .run();
    return;
  }

  const claimedAt = new Date().toISOString();
  const staleBefore = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const candidate = await db
    .prepare(
      `
      SELECT id
      FROM drive_transfer_items
      WHERE run_id = ?
        AND status IN ('waiting', 'preflighted', 'initializing', 'transferring', 'completing', 'verifying')
        AND (lease_token IS NULL OR lease_claimed_at < ?)
      ORDER BY CASE status
        WHEN 'waiting' THEN 1 WHEN 'verifying' THEN 2 WHEN 'completing' THEN 3
        WHEN 'transferring' THEN 4 WHEN 'initializing' THEN 5 ELSE 6 END,
        created_at ASC
      LIMIT 1
    `,
    )
    .bind(FOUNDING_DRIVE_RUN_ID, staleBefore)
    .first<{ id: string }>();
  if (!candidate) {
    await finalizeRunStatus();
    return;
  }

  const lease = crypto.randomUUID();
  const claim = await db
    .prepare(
      `
      UPDATE drive_transfer_items
      SET lease_token = ?, lease_claimed_at = ?, updated_at = ?
      WHERE id = ? AND run_id = ?
        AND status IN ('waiting', 'preflighted', 'initializing', 'transferring', 'completing', 'verifying')
        AND (lease_token IS NULL OR lease_claimed_at < ?)
        AND EXISTS (
          SELECT 1 FROM drive_transfer_runs
          WHERE id = ? AND status = 'running'
        )
    `,
    )
    .bind(
      lease,
      claimedAt,
      claimedAt,
      candidate.id,
      FOUNDING_DRIVE_RUN_ID,
      staleBefore,
      FOUNDING_DRIVE_RUN_ID,
    )
    .run();
  if (Number(claim.meta.changes ?? 0) !== 1) return;

  try {
    const item = await readTransferItem(candidate.id);
    if (!item) throw new Error("DRIVE_TRANSFER_ITEM_NOT_FOUND");
    if (item.archiveAssetId) {
      await markItemArchived(item, lease);
    } else if (!item.sourceSnapshotSha256 || !item.sourceRevisionId || !item.sourceContentSha256) {
      await preflightTransferItem(request, actor, item, lease);
    } else if (!item.uploadId) {
      await initializeTransferItem(request, actor, item, lease);
    } else if (new Set(["initiated", "uploading"]).has(item.uploadStatus ?? "")) {
      const partManifest = await uploadedPartManifest(item.uploadId);
      if (
        partManifest.count > Number(item.totalParts ?? 0) ||
        (partManifest.count > 0 &&
          (partManifest.min !== 1 || partManifest.max !== partManifest.count))
      ) {
        throw new GoogleDriveTransferError(
          "DRIVE_UPLOAD_PART_MANIFEST_INVALID",
          "The private archive part manifest is not contiguous and requires owner review.",
          409,
        );
      }
      if (partManifest.count >= Number(item.totalParts ?? 0)) {
        await completeTransferItem(request, actor, item, lease);
      } else {
        await transferOnePart(request, actor, item, lease, partManifest.count + 1);
      }
    } else if (item.uploadStatus === "completing") {
      await completeTransferItem(request, actor, item, lease);
    } else if (item.uploadStatus === "uploaded_unverified") {
      await verifyTransferItem(request, item, lease);
    } else if (item.uploadStatus === "archive_validated") {
      if (!item.itemSha256) {
        await recordValidatedArchiveIdentity(request, actor, item, lease);
      } else {
        await attachTransferItem(request, item, lease);
      }
    } else if (item.uploadStatus === "integrity_quarantined") {
      throw new GoogleDriveTransferError(
        "ARCHIVE_INTEGRITY_QUARANTINED",
        "This master is quarantined for owner review and was not attached.",
        409,
      );
    } else {
      throw new GoogleDriveTransferError(
        "DRIVE_UPLOAD_STATE_UNSUPPORTED",
        "This transfer checkpoint requires owner review before it can continue.",
        409,
      );
    }
  } catch (reason) {
    const failure = migrationErrorDetails(reason);
    if (
      failure.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && (reason.name === "AbortError" || reason.name === "SyntaxError"))
    )
      logError("studio.drive.checkpoint", reason, { request, status: failure.status });
    const needsReauthorization = driveReauthorizationCodes.has(failure.code);
    if (needsReauthorization) {
      await markGoogleDriveConnectionForReauthorization(actor, failure.code);
    }
    const retryable =
      (failure.retryable || needsReauthorization) && !nonRetryableCodes.has(failure.code);
    const pauseForFailure =
      needsReauthorization || !retryable || (retryable && failure.code.startsWith("DRIVE_"));
    const now = new Date().toISOString();
    // Check the claim before clearing it. An expired operation must not pause
    // a newer owner, and a late failure must preserve a terminal run decision.
    await db.batch([
      db
        .prepare(
          `
          UPDATE drive_transfer_runs
          SET status = CASE WHEN ? = 1 THEN 'paused' ELSE status END,
              paused_at = CASE WHEN ? = 1 THEN ? ELSE paused_at END,
              last_checkpoint_at = ?, updated_at = ?, version = version + 1
          WHERE id = ? AND status = 'running'
            AND EXISTS (
              SELECT 1 FROM drive_transfer_items
              WHERE id = ? AND run_id = drive_transfer_runs.id AND lease_token = ?
            )
        `,
        )
        .bind(
          pauseForFailure ? 1 : 0,
          pauseForFailure ? 1 : 0,
          now,
          now,
          now,
          FOUNDING_DRIVE_RUN_ID,
          candidate.id,
          lease,
        ),
      db
        .prepare(
          `
          UPDATE drive_transfer_items
          SET status = 'failed', retryable = ?, last_error_code = ?,
              lease_token = NULL, lease_claimed_at = NULL, updated_at = ?
          WHERE id = ? AND lease_token = ?
        `,
        )
        .bind(retryable ? 1 : 0, failure.code, now, candidate.id, lease),
    ]);
    return;
  } finally {
    await db
      .prepare(
        `
        UPDATE drive_transfer_items
        SET lease_token = NULL, lease_claimed_at = NULL
        WHERE id = ? AND lease_token = ?
      `,
      )
      .bind(candidate.id, lease)
      .run();
  }
  await finalizeRunStatus();
}

async function preflightTransferItem(
  request: Request,
  actor: string,
  item: TransferItem,
  lease: string,
) {
  const accessToken = await currentGoogleDriveAccessToken(actor);
  const metadata = await readGoogleDriveMetadata(accessToken, item.sourceFileId);
  assertDriveMetadataMatches(item, metadata);
  const sourceSnapshotSha256 = await driveSourceSnapshotSha256(metadata);
  const sourceRevisionId = metadata.headRevisionId;
  const sourceContentSha256 = metadata.sha256Checksum;
  if (!sourceRevisionId || !sourceContentSha256) {
    throw new GoogleDriveTransferError(
      "DRIVE_SOURCE_CHECKSUM_UNAVAILABLE",
      "This Drive master does not expose the immutable revision and SHA-256 evidence required for migration.",
      409,
    );
  }
  const orientation =
    metadata.width && metadata.height ? mediaOrientation(metadata.width, metadata.height) : null;
  const now = new Date().toISOString();
  const db = getD1();
  const prepared = await db.batch([
    db
      .prepare(
        `
        UPDATE drive_transfer_items
        SET source_snapshot_sha256 = COALESCE(source_snapshot_sha256, ?),
            source_revision_id = COALESCE(source_revision_id, ?),
            source_content_sha256 = COALESCE(source_content_sha256, ?),
            status = 'preflighted', attempt_count = attempt_count + 1,
            retryable = 1, last_error_code = NULL, updated_at = ?
        WHERE id = ? AND lease_token = ? AND upload_id IS NULL
          AND (source_snapshot_sha256 IS NULL OR source_snapshot_sha256 = ?)
          AND (source_revision_id IS NULL OR source_revision_id = ?)
          AND (source_content_sha256 IS NULL OR source_content_sha256 = ?)
      `,
      )
      .bind(
        sourceSnapshotSha256,
        sourceRevisionId,
        sourceContentSha256,
        now,
        item.id,
        lease,
        sourceSnapshotSha256,
        sourceRevisionId,
        sourceContentSha256,
      ),
    // Only project metadata from the source pin accepted under this lease.
    db
      .prepare(
        `
        UPDATE official_channel_media
        SET width = CASE WHEN ? IS NULL THEN width ELSE ? END,
            height = CASE WHEN ? IS NULL THEN height ELSE ? END,
            duration_ms = CASE WHEN ? IS NULL THEN duration_ms ELSE ? END,
            orientation = CASE WHEN ? IS NULL THEN orientation ELSE ? END,
            updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo' AND channel_id = ?
          AND source_provider = 'google_drive' AND source_file_id = ?
          AND automatic_publish = 0 AND automatic_syndication = 0
          AND EXISTS (
            SELECT 1 FROM drive_transfer_items
            WHERE id = ? AND lease_token = ? AND status = 'preflighted'
              AND upload_id IS NULL
              AND source_snapshot_sha256 = ?
              AND source_revision_id = ?
              AND source_content_sha256 = ?
          )
      `,
      )
      .bind(
        metadata.width,
        metadata.width,
        metadata.height,
        metadata.height,
        metadata.durationMillis,
        metadata.durationMillis,
        orientation,
        orientation,
        now,
        item.mediaId,
        item.channelId,
        item.sourceFileId,
        item.id,
        lease,
        sourceSnapshotSha256,
        sourceRevisionId,
        sourceContentSha256,
      ),
    db
      .prepare(
        `
        INSERT OR IGNORE INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, 'org_tngo', ?, 'drive_transfer.source_preflighted',
               'official_channel_media', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM drive_transfer_items
          WHERE id = ? AND lease_token = ?
            AND source_snapshot_sha256 = ?
            AND source_revision_id = ?
            AND source_content_sha256 = ?
        )
      `,
      )
      .bind(
        `audit_${item.id}_source_preflighted`,
        actor,
        item.mediaId,
        requestId(request),
        JSON.stringify({
          byteSize: item.byteSize,
          mimeType: item.mimeType,
          width: metadata.width,
          height: metadata.height,
          durationMillis: metadata.durationMillis,
          orientation,
          sourceAccess: "read_only",
        }),
        now,
        item.id,
        lease,
        sourceSnapshotSha256,
        sourceRevisionId,
        sourceContentSha256,
      ),
  ]);
  if (
    Number(prepared[0]?.meta.changes ?? 0) !== 1 ||
    Number(prepared[1]?.meta.changes ?? 0) !== 1
  ) {
    throw new Error("DRIVE_SOURCE_PREFLIGHT_CONFLICT");
  }
}

async function initializeTransferItem(
  request: Request,
  actor: string,
  item: TransferItem,
  lease: string,
) {
  const db = getD1();
  if (!item.sourceSnapshotSha256 || !item.sourceRevisionId || !item.sourceContentSha256) {
    throw new Error("DRIVE_SOURCE_PREFLIGHT_REQUIRED");
  }
  const initializing = await db
    .prepare(
      `UPDATE drive_transfer_items SET status = 'initializing' WHERE id = ? AND lease_token = ?`,
    )
    .bind(item.id, lease)
    .run();
  if (Number(initializing.meta.changes ?? 0) !== 1) {
    throw new Error("DRIVE_UPLOAD_INITIALIZATION_CONFLICT");
  }
  const accessToken = await currentGoogleDriveAccessToken(actor);
  const metadata = await readGoogleDriveMetadata(accessToken, item.sourceFileId);
  await assertPinnedSource(
    item,
    metadata,
    "The Drive source changed after its transfer preflight.",
  );
  const sourceFingerprint = await sha256Hex(
    `drive-source|${item.mediaId}|${item.sourceContentSha256}|${item.byteSize}`,
  );
  const idempotencyKey = `drive-v1-${await sha256Hex(`${item.mediaId}|${item.sourceRevisionId}|${item.sourceContentSha256}`)}`;
  const channel = launchManufacturerById(item.channelId);
  if (!channel) throw new Error("LAUNCH_CHANNEL_REQUIRED");
  const response = await createMediaUpload(
    internalRequest(
      request,
      "/api/studio/media-uploads",
      "POST",
      {
        channelId: item.channelId,
        canonicalMode: "existing",
        targetMediaId: item.mediaId,
        title: item.title,
        synopsis: item.synopsis,
        contentCategory: driveTransferContentCategory(item.collection),
        modelNames: [],
        language: "en",
        rightsOwner: item.brandName,
        rightsConfirmed: false,
        musicRightsStatus: "unconfirmed",
        territory: "worldwide",
        commercialDisclosure: channel.defaultDisclosure,
        publicReleaseConfirmed: false,
        filename: metadata.name,
        mimeType: metadata.mimeType,
        byteSize: metadata.size,
        clientFingerprintSha256: sourceFingerprint,
      },
      { "idempotency-key": idempotencyKey },
    ),
  );
  const result = await requireRouteResult<{
    upload?: { id?: string };
  }>(response);
  const uploadId = result.upload?.id;
  if (!uploadId) throw new Error("DRIVE_UPLOAD_INITIALIZATION_FAILED");
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString();
  const updated = await db.batch([
    db
      .prepare(
        `
        UPDATE media_uploads
        SET intake_source = 'drive_cloud_migration', expires_at = ?, updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo'
          AND target_media_id = ? AND intake_source IN ('tngo_portal', 'drive_cloud_migration')
          AND EXISTS (
            SELECT 1 FROM drive_transfer_items
            WHERE id = ? AND lease_token = ? AND upload_id IS NULL
          )
      `,
      )
      .bind(expiresAt, now, uploadId, item.mediaId, item.id, lease),
    db
      .prepare(
        `
        UPDATE drive_transfer_items
        SET upload_id = ?, status = 'transferring', attempt_count = attempt_count + 1,
            retryable = 1, last_error_code = NULL, updated_at = ?
        WHERE id = ? AND lease_token = ? AND upload_id IS NULL
      `,
      )
      .bind(uploadId, now, item.id, lease),
  ]);
  if (Number(updated[0]?.meta.changes ?? 0) !== 1 || Number(updated[1]?.meta.changes ?? 0) !== 1) {
    throw new Error("DRIVE_UPLOAD_INITIALIZATION_CONFLICT");
  }
}

async function transferOnePart(
  request: Request,
  actor: string,
  item: TransferItem,
  lease: string,
  partNumber: number,
) {
  if (!item.uploadId || !item.partSize || !item.totalParts)
    throw new Error("DRIVE_UPLOAD_STATE_INVALID");
  if (!item.sourceRevisionId) throw new Error("DRIVE_SOURCE_PREFLIGHT_REQUIRED");
  const accessToken = await currentGoogleDriveAccessToken(actor);
  const metadata = await readGoogleDriveMetadata(accessToken, item.sourceFileId);
  await assertPinnedSource(item, metadata, "The Drive source changed during transfer.");
  const length = uploadPartLength(item.byteSize, item.partSize, partNumber);
  const offset = (partNumber - 1) * item.partSize;
  const bytes = await readGoogleDriveRange({
    accessToken,
    fileId: item.sourceFileId,
    revisionId: item.sourceRevisionId,
    offset,
    length,
    totalSize: item.byteSize,
  });
  const partRequest = internalBinaryRequest(
    request,
    `/api/studio/media-uploads/${encodeURIComponent(item.uploadId)}/parts/${partNumber}`,
    bytes,
  );
  const response = await acceptMediaPart(partRequest, {
    params: Promise.resolve({ uploadId: item.uploadId, partNumber: String(partNumber) }),
  });
  const result = await requireRouteResult<{ uploadedBytes?: number }>(response);
  const uploadedBytes = result.uploadedBytes ?? offset + length;
  if (
    typeof uploadedBytes !== "number" ||
    !Number.isSafeInteger(uploadedBytes) ||
    uploadedBytes !== offset + length
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_PIPELINE_RESPONSE_INVALID",
      "The private archive pipeline returned an inconsistent part checkpoint.",
      503,
      true,
    );
  }
  const now = new Date().toISOString();
  const updated = await getD1()
    .prepare(
      `
      UPDATE drive_transfer_items
      SET status = CASE WHEN ? >= byte_size THEN 'completing' ELSE 'transferring' END,
          transferred_bytes = ?, retryable = 1, last_error_code = NULL,
          updated_at = ?
      WHERE id = ? AND lease_token = ?
    `,
    )
    .bind(uploadedBytes, uploadedBytes, now, item.id, lease)
    .run();
  if (Number(updated.meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_TRANSFER_CHECKPOINT_CONFLICT",
      "The copied archive part was accepted, but its transfer checkpoint changed concurrently.",
      409,
      true,
    );
  }
}

async function completeTransferItem(
  request: Request,
  actor: string,
  item: TransferItem,
  lease: string,
) {
  if (!item.uploadId) throw new Error("DRIVE_UPLOAD_STATE_INVALID");
  const accessToken = await currentGoogleDriveAccessToken(actor);
  const metadata = await readGoogleDriveMetadata(accessToken, item.sourceFileId);
  await assertPinnedSource(item, metadata, "The Drive source changed before archive completion.");
  const response = await completeMediaUpload(
    internalRequest(
      request,
      `/api/studio/media-uploads/${encodeURIComponent(item.uploadId)}/complete`,
      "POST",
    ),
    { params: Promise.resolve({ uploadId: item.uploadId }) },
  );
  await requireRouteResult(response);
  const completed = await getD1()
    .prepare(
      `
      UPDATE drive_transfer_items
      SET status = 'verifying', transferred_bytes = byte_size,
          retryable = 1, last_error_code = NULL, updated_at = ?
      WHERE id = ? AND lease_token = ?
    `,
    )
    .bind(new Date().toISOString(), item.id, lease)
    .run();
  if (Number(completed.meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_ARCHIVE_STATE_INVALID",
      "The private archive completion checkpoint did not match the active transfer lease.",
      409,
    );
  }
}

async function verifyTransferItem(request: Request, item: TransferItem, lease: string) {
  if (!item.uploadId) throw new Error("DRIVE_UPLOAD_STATE_INVALID");
  const response = await verifyMediaArchive(
    internalRequest(
      request,
      `/api/studio/media-uploads/${encodeURIComponent(item.uploadId)}/verify-archive`,
      "POST",
    ),
    { params: Promise.resolve({ uploadId: item.uploadId }) },
  );
  await requireRouteResult(response);
  const verificationCheckpoint = await getD1()
    .prepare(
      `
      UPDATE drive_transfer_items
      SET status = 'verifying', retryable = 1, last_error_code = NULL, updated_at = ?
      WHERE id = ? AND lease_token = ?
    `,
    )
    .bind(new Date().toISOString(), item.id, lease)
    .run();
  if (Number(verificationCheckpoint.meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_ARCHIVE_STATE_INVALID",
      "The private archive verification checkpoint did not match the active transfer lease.",
      409,
    );
  }
}

async function recordValidatedArchiveIdentity(
  request: Request,
  actor: string,
  item: TransferItem,
  lease: string,
) {
  if (
    !item.uploadId ||
    !item.storageKey ||
    !item.uploadAssetId ||
    !item.partSize ||
    !item.totalParts ||
    !item.sourceContentSha256 ||
    !item.sourceRevisionId ||
    !item.archiveObjectVersion ||
    !item.archiveEtag ||
    !item.integrityManifestSha256 ||
    item.archiveVerificationStatus !== "verified"
  ) {
    throw new Error("DRIVE_ARCHIVE_STATE_INVALID");
  }
  const accessToken = await currentGoogleDriveAccessToken(actor);
  const metadata = await readGoogleDriveMetadata(accessToken, item.sourceFileId);
  await assertPinnedSource(
    item,
    metadata,
    "The Drive source changed before final archive identity was recorded.",
  );
  const object = await getMediaBucket().head(item.storageKey);
  if (
    !object ||
    object.size !== item.byteSize ||
    object.etag !== item.archiveEtag ||
    object.version !== item.archiveObjectVersion ||
    object.httpMetadata?.contentType !== item.mimeType ||
    object.customMetadata?.organization !== "org_tngo" ||
    object.customMetadata?.channel !== item.channelId ||
    object.customMetadata?.asset !== item.uploadAssetId ||
    object.customMetadata?.targetMedia !== item.mediaId
  ) {
    throw new GoogleDriveTransferError(
      "ARCHIVE_FULL_HASH_MISMATCH",
      "The private R2 master generation changed before its source identity was recorded.",
      409,
    );
  }
  const partsResult = await getD1()
    .prepare(
      `
      SELECT part_number AS partNumber, sha256, byte_size AS byteSize,
             archive_verified_at AS archiveVerifiedAt
      FROM media_upload_parts
      WHERE upload_id = ?
      ORDER BY part_number ASC
    `,
    )
    .bind(item.uploadId)
    .all<{
      partNumber: number;
      sha256: string;
      byteSize: number;
      archiveVerifiedAt: string | null;
    }>();
  if (partsResult.results.length !== item.totalParts) {
    throw new GoogleDriveTransferError(
      "ARCHIVE_FULL_HASH_MISMATCH",
      "The verified R2 part ledger no longer matches the declared master.",
      409,
    );
  }
  let verifiedBytes = 0;
  for (let index = 0; index < partsResult.results.length; index += 1) {
    const part = partsResult.results[index];
    const partNumber = index + 1;
    if (
      part.partNumber !== partNumber ||
      part.byteSize !== uploadPartLength(item.byteSize, item.partSize ?? 0, partNumber) ||
      !/^[a-f0-9]{64}$/.test(part.sha256) ||
      !part.archiveVerifiedAt
    ) {
      throw new GoogleDriveTransferError(
        "ARCHIVE_FULL_HASH_MISMATCH",
        "The verified R2 part ledger is incomplete or non-contiguous.",
        409,
      );
    }
    verifiedBytes += part.byteSize;
  }
  if (verifiedBytes !== item.byteSize) {
    throw new GoogleDriveTransferError(
      "ARCHIVE_FULL_HASH_MISMATCH",
      "The verified R2 byte count no longer matches the Drive master.",
      409,
    );
  }
  const archiveManifestSha256 = await sha256Hex(
    JSON.stringify(
      partsResult.results.map(({ partNumber, sha256, byteSize }) => ({
        partNumber,
        sha256,
        byteSize,
      })),
    ),
  );
  if (archiveManifestSha256 !== item.integrityManifestSha256) {
    throw new GoogleDriveTransferError(
      "ARCHIVE_FULL_HASH_MISMATCH",
      "The ordered R2 part manifest changed after assembly.",
      409,
    );
  }
  const digest = item.sourceContentSha256;
  const now = new Date().toISOString();
  const db = getD1();
  // Gate the first write on every identity target; later writes and the audit
  // depend on this accepted item pin within the same transaction.
  const updated = await db.batch([
    db
      .prepare(
        `
        UPDATE drive_transfer_items
        SET sha256 = ?, hashed_parts = ?, hashed_bytes = byte_size,
            archive_manifest_sha256 = COALESCE(archive_manifest_sha256, ?),
            status = 'verifying', retryable = 1, last_error_code = NULL,
            updated_at = ?
        WHERE id = ? AND lease_token = ?
          AND source_content_sha256 = ? AND source_revision_id = ?
          AND archive_object_version = ?
          AND (sha256 IS NULL OR sha256 = ?)
          AND (archive_manifest_sha256 IS NULL OR archive_manifest_sha256 = ?)
          AND EXISTS (
            SELECT 1 FROM media_assets asset
            JOIN media_uploads upload
              ON upload.asset_id = asset.id AND upload.organization_id = asset.organization_id
            WHERE asset.id = ? AND asset.organization_id = 'org_tngo'
              AND asset.status = 'archive_validated' AND (asset.sha256 IS NULL OR asset.sha256 = ?)
              AND upload.id = ? AND upload.status = 'archive_validated'
              AND upload.archive_verification_status = 'verified'
              AND upload.integrity_manifest_sha256 = ? AND upload.archive_etag = ?
              AND (upload.client_sha256 IS NULL OR upload.client_sha256 = ?)
          )
      `,
      )
      .bind(
        digest,
        item.totalParts,
        archiveManifestSha256,
        now,
        item.id,
        lease,
        digest,
        item.sourceRevisionId,
        item.archiveObjectVersion,
        digest,
        archiveManifestSha256,
        item.uploadAssetId,
        digest,
        item.uploadId,
        archiveManifestSha256,
        item.archiveEtag,
        digest,
      ),
    db
      .prepare(
        `
        UPDATE media_assets
        SET sha256 = ?, updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo'
          AND status = 'archive_validated' AND (sha256 IS NULL OR sha256 = ?)
          AND EXISTS (
            SELECT 1 FROM drive_transfer_items
            WHERE id = ? AND upload_id = ? AND media_id = ?
              AND lease_token = ? AND sha256 = ?
              AND source_content_sha256 = ? AND archive_manifest_sha256 = ?
              AND archive_object_version = ? AND hashed_bytes = byte_size
          )
      `,
      )
      .bind(
        digest,
        now,
        item.uploadAssetId,
        digest,
        item.id,
        item.uploadId,
        item.mediaId,
        lease,
        digest,
        digest,
        archiveManifestSha256,
        item.archiveObjectVersion,
      ),
    db
      .prepare(
        `
        UPDATE media_uploads
        SET client_sha256 = ?, updated_at = ?
        WHERE id = ? AND organization_id = 'org_tngo'
          AND status = 'archive_validated'
          AND archive_verification_status = 'verified'
          AND integrity_manifest_sha256 = ? AND archive_etag = ?
          AND (client_sha256 IS NULL OR client_sha256 = ?)
          AND EXISTS (
            SELECT 1 FROM drive_transfer_items
            WHERE id = ? AND upload_id = ? AND media_id = ?
              AND lease_token = ? AND sha256 = ?
              AND source_content_sha256 = ? AND archive_manifest_sha256 = ?
              AND archive_object_version = ? AND hashed_bytes = byte_size
          )
      `,
      )
      .bind(
        digest,
        now,
        item.uploadId,
        archiveManifestSha256,
        item.archiveEtag,
        digest,
        item.id,
        item.uploadId,
        item.mediaId,
        lease,
        digest,
        digest,
        archiveManifestSha256,
        item.archiveObjectVersion,
      ),
    db
      .prepare(
        `
        INSERT OR IGNORE INTO audit_events
          (id, organization_id, actor_email, action, entity_type, entity_id,
           request_id, payload_json, created_at)
        SELECT ?, 'org_tngo', ?, 'drive_transfer.archive_identity_recorded',
               'media_upload', ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM drive_transfer_items
          WHERE id = ? AND lease_token = ? AND sha256 = ?
            AND archive_manifest_sha256 = ? AND archive_object_version = ?
            AND hashed_bytes = byte_size
        )
      `,
      )
      .bind(
        `audit_${item.uploadId}_source_sha256`,
        actor,
        item.uploadId,
        requestId(request),
        JSON.stringify({
          mediaId: item.mediaId,
          byteSize: item.byteSize,
          partCount: item.totalParts,
          integrityMethod: "google_drive_source_sha256_plus_ordered_r2_part_rehash",
        }),
        now,
        item.id,
        lease,
        digest,
        archiveManifestSha256,
        item.archiveObjectVersion,
      ),
  ]);
  if (
    Number(updated[0]?.meta.changes ?? 0) !== 1 ||
    Number(updated[1]?.meta.changes ?? 0) !== 1 ||
    Number(updated[2]?.meta.changes ?? 0) !== 1
  ) {
    throw new GoogleDriveTransferError(
      "ARCHIVE_FULL_HASH_MISMATCH",
      "The archive identity changed while its source SHA-256 evidence was recorded.",
      409,
    );
  }
}

async function attachTransferItem(request: Request, item: TransferItem, lease: string) {
  if (!item.uploadId) throw new Error("DRIVE_ARCHIVE_STATE_INVALID");
  const response = await attachMediaArchive(
    internalRequest(
      request,
      `/api/studio/official-channel-media/${encodeURIComponent(item.mediaId)}/attach-upload`,
      "POST",
      { uploadId: item.uploadId },
    ),
    { params: Promise.resolve({ mediaId: item.mediaId }) },
  );
  await requireRouteResult(response);
  const attached = await getD1()
    .prepare(
      `
      UPDATE drive_transfer_items
      SET status = 'rights_hold', retryable = 0, last_error_code = NULL,
          updated_at = ?
      WHERE id = ? AND lease_token = ? AND sha256 IS NOT NULL
        AND sha256 = source_content_sha256 AND hashed_bytes = byte_size
        AND archive_object_version IS NOT NULL
        AND archive_manifest_sha256 IS NOT NULL
    `,
    )
    .bind(new Date().toISOString(), item.id, lease)
    .run();
  if (Number(attached.meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_ARCHIVE_STATE_INVALID",
      "The private archive attachment did not match its verified transfer evidence.",
      409,
    );
  }
}

async function markItemArchived(item: TransferItem, lease: string) {
  if (
    !item.uploadAssetId ||
    item.archiveAssetId !== item.uploadAssetId ||
    !item.assetSha256 ||
    item.assetSha256 !== item.sourceContentSha256 ||
    !item.archiveObjectVersion ||
    !item.archiveManifestSha256
  ) {
    throw new GoogleDriveTransferError(
      "ARCHIVE_FULL_HASH_MISMATCH",
      "The attached archive is missing its source SHA-256 or archive evidence.",
      409,
    );
  }
  const updated = await getD1()
    .prepare(
      `
      UPDATE drive_transfer_items
      SET status = CASE WHEN ? = 'blocked_rights' THEN 'rights_hold' ELSE 'archived_private' END,
          sha256 = COALESCE(sha256, ?), hashed_bytes = byte_size,
          hashed_parts = COALESCE(?, hashed_parts), retryable = 0,
          last_error_code = NULL, updated_at = ?
      WHERE id = ? AND lease_token = ?
        AND source_content_sha256 = ?
        AND archive_object_version IS NOT NULL
        AND archive_manifest_sha256 IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM official_channel_media media
          JOIN media_uploads upload
            ON upload.id = drive_transfer_items.upload_id
              AND upload.organization_id = drive_transfer_items.organization_id
          JOIN media_assets asset
            ON asset.id = upload.asset_id AND asset.organization_id = upload.organization_id
          WHERE media.id = drive_transfer_items.media_id
            AND media.organization_id = drive_transfer_items.organization_id
            AND media.archive_asset_id = asset.id
            AND asset.sha256 = drive_transfer_items.source_content_sha256
        )
    `,
    )
    .bind(
      item.processingStatus,
      item.assetSha256,
      item.totalParts,
      new Date().toISOString(),
      item.id,
      lease,
      item.assetSha256,
    )
    .run();
  if (Number(updated.meta.changes ?? 0) !== 1) {
    throw new GoogleDriveTransferError(
      "DRIVE_ARCHIVE_STATE_INVALID",
      "The attached archive no longer matches its verified transfer evidence.",
      409,
    );
  }
}

async function readTransferItem(id: string) {
  return getD1()
    .prepare(
      `
      SELECT item.id, item.run_id AS runId, item.media_id AS mediaId,
             item.channel_id AS channelId, channel.name AS brandName,
             item.source_file_id AS sourceFileId, item.source_path AS sourcePath,
             item.source_filename AS sourceFilename, item.mime_type AS mimeType,
             media.title,
              item.byte_size AS byteSize,
              item.source_snapshot_sha256 AS sourceSnapshotSha256,
              item.source_revision_id AS sourceRevisionId,
              item.source_content_sha256 AS sourceContentSha256,
              item.sha256 AS itemSha256,
              item.archive_object_version AS archiveObjectVersion,
              item.archive_manifest_sha256 AS archiveManifestSha256,
              item.upload_id AS uploadId, item.status, item.attempt_count AS attemptCount,
             media.collection, media.description AS synopsis,
             media.archive_asset_id AS archiveAssetId,
             upload.status AS uploadStatus, upload.asset_id AS uploadAssetId,
              upload.uploaded_bytes AS uploadedBytes, upload.part_size AS partSize,
              upload.total_parts AS totalParts, upload.storage_key AS storageKey,
              upload.archive_etag AS archiveEtag,
              upload.integrity_manifest_sha256 AS integrityManifestSha256,
              upload.archive_verification_status AS archiveVerificationStatus,
             asset.sha256 AS assetSha256, processing.status AS processingStatus
      FROM drive_transfer_items item
      JOIN official_channel_media media
        ON media.id = item.media_id AND media.organization_id = item.organization_id
       AND media.channel_id = item.channel_id
      JOIN channels channel
        ON channel.id = item.channel_id AND channel.organization_id = item.organization_id
      LEFT JOIN media_uploads upload
        ON upload.id = item.upload_id AND upload.organization_id = item.organization_id
      LEFT JOIN media_assets asset
        ON asset.id = upload.asset_id AND asset.organization_id = upload.organization_id
      LEFT JOIN media_processing_jobs processing
        ON processing.asset_id = asset.id AND processing.organization_id = asset.organization_id
       AND processing.job_type = 'adaptive_package'
      WHERE item.id = ? AND item.run_id = ?
      LIMIT 1
    `,
    )
    .bind(id, FOUNDING_DRIVE_RUN_ID)
    .first<TransferItem>();
}

async function uploadedPartManifest(uploadId: string) {
  const row = await getD1()
    .prepare(
      `
      SELECT COUNT(*) AS count,
             COALESCE(MIN(part_number), 0) AS min_part,
             COALESCE(MAX(part_number), 0) AS max_part
      FROM media_upload_parts
      WHERE upload_id = ?
    `,
    )
    .bind(uploadId)
    .first<{ count: number; min_part: number; max_part: number }>();
  return {
    count: Number(row?.count ?? 0),
    min: Number(row?.min_part ?? 0),
    max: Number(row?.max_part ?? 0),
  };
}

async function finalizeRunStatus() {
  const db = getD1();
  const counts = await db
    .prepare(
      `
      SELECT COUNT(*) AS total,
             SUM(CASE WHEN status IN ('archived_private', 'rights_hold') THEN 1 ELSE 0 END) AS archived,
             SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed,
             SUM(CASE WHEN status IN ('waiting', 'preflighted', 'initializing', 'transferring', 'completing', 'verifying') THEN 1 ELSE 0 END) AS active
      FROM drive_transfer_items WHERE run_id = ?
    `,
    )
    .bind(FOUNDING_DRIVE_RUN_ID)
    .first<{ total: number; archived: number; failed: number; active: number }>();
  const total = Number(counts?.total ?? 0);
  const archived = Number(counts?.archived ?? 0);
  const failed = Number(counts?.failed ?? 0);
  const active = Number(counts?.active ?? 0);
  const now = new Date().toISOString();
  // The read chooses a candidate transition; each terminal write rechecks the
  // current ledger so concurrent work cannot be finalized from stale totals.
  if (total === FOUNDING_DRIVE_PENDING_COUNT && archived === total) {
    await db
      .prepare(
        `
        UPDATE drive_transfer_runs
        SET status = 'completed', completed_at = COALESCE(completed_at, ?),
            last_checkpoint_at = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND status = 'running'
          AND (SELECT COUNT(*) FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id) = ?
          AND NOT EXISTS (
            SELECT 1 FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id
              AND status NOT IN ('archived_private', 'rights_hold')
          )
      `,
      )
      .bind(now, now, now, FOUNDING_DRIVE_RUN_ID, FOUNDING_DRIVE_PENDING_COUNT)
      .run();
  } else if (active === 0 && failed > 0) {
    await db
      .prepare(
        `
        UPDATE drive_transfer_runs
        SET status = 'completed_with_errors', completed_at = ?,
            last_checkpoint_at = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND status = 'running'
          AND EXISTS (
            SELECT 1 FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id AND status = 'failed'
          )
          AND NOT EXISTS (
            SELECT 1 FROM drive_transfer_items WHERE run_id = drive_transfer_runs.id
              AND status IN ('waiting', 'preflighted', 'initializing', 'transferring', 'completing', 'verifying')
          )
      `,
      )
      .bind(now, now, now, FOUNDING_DRIVE_RUN_ID)
      .run();
  } else {
    await db
      .prepare(
        `
        UPDATE drive_transfer_runs
        SET last_checkpoint_at = ?, updated_at = ?
        WHERE id = ? AND status = 'running'
      `,
      )
      .bind(now, now, FOUNDING_DRIVE_RUN_ID)
      .run();
  }
}

async function migrationSnapshot() {
  const db = getD1();
  const [connection, run, itemsResult] = await Promise.all([
    db
      .prepare(
        `
        SELECT status, last_verified_at AS lastVerifiedAt,
               last_error_code AS lastErrorCode
        FROM drive_transfer_connections
        WHERE id = ? AND organization_id = 'org_tngo'
        LIMIT 1
      `,
      )
      .bind(FOUNDING_DRIVE_CONNECTION_ID)
      .first<{
        status: string;
        lastVerifiedAt: string | null;
        lastErrorCode: string | null;
      }>(),
    db
      .prepare(
        `
        SELECT id, status, total_items AS totalItems, total_bytes AS totalBytes,
               version, started_at AS startedAt, paused_at AS pausedAt,
               completed_at AS completedAt, last_checkpoint_at AS lastCheckpointAt
        FROM drive_transfer_runs
        WHERE id = ? AND organization_id = 'org_tngo'
        LIMIT 1
      `,
      )
      .bind(FOUNDING_DRIVE_RUN_ID)
      .first<{
        id: string;
        status: string;
        totalItems: number;
        totalBytes: number;
        version: number;
        startedAt: string | null;
        pausedAt: string | null;
        completedAt: string | null;
        lastCheckpointAt: string | null;
      }>(),
    db
      .prepare(
        `
        SELECT item.id, item.channel_id AS channelId,
               channel.slug AS channelSlug, channel.name AS channelName,
               media.title,
               item.byte_size AS byteSize, item.status, item.attempt_count AS attempts,
               item.retryable, item.last_error_code AS errorCode,
               item.sha256 IS NOT NULL AS fullHashVerified,
               COALESCE(upload.uploaded_bytes, item.transferred_bytes, 0) AS transferredBytes,
               upload.total_parts AS totalParts,
               upload.status AS uploadStatus,
               upload.archive_verification_status AS archiveVerificationStatus,
               media.archive_asset_id IS NOT NULL AS archiveAttached
        FROM drive_transfer_items item
        JOIN official_channel_media media
          ON media.id = item.media_id AND media.organization_id = item.organization_id
        JOIN channels channel
          ON channel.id = item.channel_id AND channel.organization_id = item.organization_id
        LEFT JOIN media_uploads upload
          ON upload.id = item.upload_id AND upload.organization_id = item.organization_id
        WHERE item.run_id = ?
        ORDER BY channel.name ASC, media.sort_order ASC, media.title ASC
      `,
      )
      .bind(FOUNDING_DRIVE_RUN_ID)
      .all<SnapshotItemRow>(),
  ]);
  let scopeValidated = Boolean(run);
  let snapshotRows = itemsResult.results;
  if (!run) {
    const preview = await foundingDrivePreflight();
    scopeValidated = true;
    snapshotRows = preview.pending.map((item) => ({
      id: `preview_${item.id}`,
      channelId: item.channelId,
      channelSlug: item.channelSlug,
      channelName: item.brandName,
      title: item.title,
      byteSize: Number(item.byteSize),
      status: "waiting",
      attempts: 0,
      retryable: 1,
      errorCode: null,
      fullHashVerified: 0,
      transferredBytes: 0,
      totalParts: null,
      uploadStatus: null,
      archiveVerificationStatus: null,
      archiveAttached: 0,
    }));
  }
  const items = snapshotRows.map((item) => ({
    id: item.id,
    channel: { id: item.channelId, slug: item.channelSlug, name: item.channelName },
    title: item.title,
    byteSize: Number(item.byteSize),
    status: item.status,
    phase: itemPhase(item),
    transferredBytes: Number(item.transferredBytes ?? 0),
    attempts: Number(item.attempts),
    retryable: Boolean(item.retryable),
    errorCode: item.errorCode,
    sourceIdentityRecorded: Boolean(item.fullHashVerified),
  }));
  const verifiedItems = items.filter((item) =>
    new Set(["archived_private", "rights_hold"]).has(item.status),
  );
  const brandLedger = new Map<
    string,
    {
      id: string;
      slug: string;
      name: string;
      total: number;
      libraryTotal: number;
      alreadyArchived: number;
      verified: number;
      verifiedBytes: number;
      copying: number;
      waiting: number;
      rightsHeld: number;
      failed: number;
      outsideRun: boolean;
    }
  >();
  for (const canonical of foundingDriveCanonicalItems) {
    const current = brandLedger.get(canonical.channelSlug) ?? {
      id: canonical.channelId,
      slug: canonical.channelSlug,
      name: canonical.brandName,
      total: 0,
      libraryTotal: 0,
      alreadyArchived: 0,
      verified: 0,
      verifiedBytes: 0,
      copying: 0,
      waiting: 0,
      rightsHeld: 0,
      failed: 0,
      outsideRun: canonical.channelSlug === "pof-usa",
    };
    current.libraryTotal += 1;
    if (canonical.channelSlug === "pof-usa") {
      current.alreadyArchived += 1;
      current.verified += 1;
      current.verifiedBytes += Number(canonical.byteSize);
    } else {
      current.total += 1;
    }
    brandLedger.set(canonical.channelSlug, current);
  }
  for (const item of items) {
    const current = brandLedger.get(item.channel.slug);
    if (!current) continue;
    if (new Set(["archived_private", "rights_hold"]).has(item.status)) {
      current.verified += 1;
      current.verifiedBytes += item.byteSize;
    }
    if (new Set(["initializing", "transferring", "completing", "verifying"]).has(item.status))
      current.copying += 1;
    if (item.status === "waiting" || item.status === "preflighted") current.waiting += 1;
    if (item.status === "rights_hold") current.rightsHeld += 1;
    if (item.status === "failed") current.failed += 1;
  }
  const brands = Array.from(brandLedger.values());
  const retryableFailures = items.filter(
    (item) => item.status === "failed" && item.retryable,
  ).length;
  const failedItems = items.filter((item) => item.status === "failed").length;
  const runStatus = run?.status ?? "not_started";
  return {
    connection: {
      configured: googleDriveOauthConfigured() && driveTransferSecretConfigured(),
      status: connection?.status ?? "not_connected",
      lastVerifiedAt: connection?.lastVerifiedAt ?? null,
      needsConnection: connection?.status !== "connected",
    },
    run: run
      ? {
          ...run,
          verifiedItems: verifiedItems.length,
          verifiedBytes: verifiedItems.reduce((total, item) => total + item.byteSize, 0),
          transferredBytes: items.reduce((total, item) => total + item.transferredBytes, 0),
          retryableFailures,
          rightsHeldItems: items.filter((item) => item.status === "rights_hold").length,
          actions: {
            start: runStatus === "ready" && connection?.status === "connected",
            advance: runStatus === "running",
            pause: runStatus === "running",
            resume:
              runStatus === "paused" && failedItems === 0 && connection?.status === "connected",
            retry:
              new Set(["paused", "completed_with_errors"]).has(runStatus) &&
              retryableFailures > 0 &&
              connection?.status === "connected",
          },
        }
      : {
          id: null,
          status: "not_started",
          totalItems: FOUNDING_DRIVE_PENDING_COUNT,
          totalBytes: FOUNDING_DRIVE_PENDING_BYTES,
          version: 0,
          verifiedItems: 0,
          verifiedBytes: 0,
          transferredBytes: 0,
          retryableFailures: 0,
          rightsHeldItems: 0,
          startedAt: null,
          pausedAt: null,
          completedAt: null,
          lastCheckpointAt: null,
          actions: {
            start: connection?.status === "connected",
            advance: false,
            pause: false,
            resume: false,
            retry: false,
          },
        },
    policy: {
      sourceReadOnly: true,
      computerDownload: false,
      archive: "private_r2",
      streamStarted: false,
      automaticPublish: false,
      automaticSyndication: false,
      publicReleaseSeparate: true,
    },
    scope: {
      validated: scopeValidated,
      canonicalItems: FOUNDING_DRIVE_CANONICAL_COUNT,
      transferItems: FOUNDING_DRIVE_PENDING_COUNT,
      transferBytes: FOUNDING_DRIVE_PENDING_BYTES,
      alreadyArchivedItems: 3,
      privateArchiveOnly: true,
    },
    brands,
    items,
  };
}

function itemPhase(item: {
  status: string;
  uploadStatus: string | null;
  archiveVerificationStatus: string | null;
  archiveAttached: number;
  fullHashVerified: number;
}) {
  if (item.status === "failed") return "needs_attention";
  if (item.status === "rights_hold") return "archived_rights_hold";
  if (item.status === "archived_private") return "archived_private";
  if (item.archiveAttached) return "archived_private";
  if (item.uploadStatus === "archive_validated" && !item.fullHashVerified)
    return "source_identity_recording";
  if (item.uploadStatus === "uploaded_unverified" || item.archiveVerificationStatus === "pending")
    return "archive_verification";
  if (item.status === "completing") return "completing_archive";
  if (item.status === "transferring" || item.status === "initializing") return "copying_privately";
  if (item.status === "preflighted") return "source_preflighted";
  return "waiting";
}

function internalRequest(
  source: Request,
  pathname: string,
  method: "POST" | "PUT",
  body?: unknown,
  extraHeaders: Record<string, string> = {},
) {
  const url = new URL(pathname, source.url);
  const headers = new Headers(source.headers);
  headers.set("origin", url.origin);
  headers.set("content-type", "application/json");
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
  return new Request(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function internalBinaryRequest(source: Request, pathname: string, bytes: ArrayBuffer) {
  const url = new URL(pathname, source.url);
  const headers = new Headers(source.headers);
  headers.set("origin", url.origin);
  headers.set("content-type", "application/octet-stream");
  headers.set("content-length", String(bytes.byteLength));
  return new Request(url, { method: "PUT", headers, body: bytes });
}

async function assertPinnedSource(
  item: TransferItem,
  metadata: Awaited<ReturnType<typeof readGoogleDriveMetadata>>,
  message: string,
) {
  assertDriveMetadataMatches(item, metadata);
  const snapshot = await driveSourceSnapshotSha256(metadata);
  if (
    !item.sourceSnapshotSha256 ||
    !item.sourceRevisionId ||
    !item.sourceContentSha256 ||
    snapshot !== item.sourceSnapshotSha256 ||
    metadata.headRevisionId !== item.sourceRevisionId ||
    metadata.sha256Checksum !== item.sourceContentSha256
  ) {
    throw new GoogleDriveTransferError("DRIVE_SOURCE_CHANGED", message, 409);
  }
}

async function requireRouteResult<T extends Record<string, unknown> = Record<string, unknown>>(
  response: Response,
) {
  let payload: T & { error?: string; message?: string };
  try {
    payload = (await response.json()) as T & { error?: string; message?: string };
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("Invalid pipeline response object");
    }
  } catch {
    throw new GoogleDriveTransferError(
      "DRIVE_PIPELINE_RESPONSE_INVALID",
      "The private archive pipeline returned an invalid response.",
      503,
      true,
    );
  }
  if (!response.ok) {
    const code =
      typeof payload.error === "string" && /^[A-Z0-9_]{3,80}$/.test(payload.error)
        ? payload.error
        : "DRIVE_PIPELINE_STEP_FAILED";
    throw new GoogleDriveTransferError(
      code,
      typeof payload.message === "string"
        ? payload.message
        : "The private archive pipeline step was interrupted.",
      response.status,
      response.status === 409 || response.status === 429 || response.status >= 500,
    );
  }
  return payload;
}
