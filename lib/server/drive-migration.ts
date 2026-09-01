import { getD1 } from "../../db";
import {
  FOUNDING_DRIVE_CANONICAL_BYTES,
  FOUNDING_DRIVE_CANONICAL_COUNT,
  FOUNDING_DRIVE_CONNECTION_ID,
  FOUNDING_DRIVE_PENDING_BYTES,
  FOUNDING_DRIVE_PENDING_COUNT,
  foundingDriveCanonicalItems,
  type FoundingDriveCanonicalItem,
} from "../domain/founding-drive-transfer";
import { isPermanentlyExcludedDriveItem } from "../domain/drive-intake";
import { isAcceptedVideo } from "../domain/media-intake";
import { sha256Hex } from "./crypto";
import {
  driveTokenSecretInsertStatement,
  prepareDriveTokenSecret,
  readDriveTokenSecret,
} from "./drive-transfer-secret";
import {
  GoogleDriveTransferError,
  googleDriveScope,
  refreshGoogleDriveToken,
  type GoogleDriveSourceMetadata,
} from "./google-drive-transfer";

export type CanonicalDriveRow = FoundingDriveCanonicalItem & {
  sourceProvider: string;
  archiveAssetId: string | null;
  automaticPublish: number;
  automaticSyndication: number;
};

export async function foundingDrivePreflight() {
  const rows = await getD1()
    .prepare(`
      SELECT media.id, media.channel_id AS channelId, channel.slug AS channelSlug,
             channel.name AS brandName, media.source_provider AS sourceProvider,
             media.source_file_id AS sourceFileId, media.source_path AS sourcePath,
             media.title, media.mime_type AS mimeType, media.byte_size AS byteSize,
             media.collection, media.inclusion_status AS inclusionStatus,
             media.release_status AS releaseStatus,
             media.archive_asset_id AS archiveAssetId,
             media.automatic_publish AS automaticPublish,
             media.automatic_syndication AS automaticSyndication
      FROM official_channel_media media
      JOIN channels channel
        ON channel.id = media.channel_id
       AND channel.organization_id = media.organization_id
       AND channel.channel_type = 'manufacturer'
       AND channel.verification_status = 'verified'
       AND channel.publishing_status = 'active'
      WHERE media.organization_id = 'org_tngo'
        AND media.source_provider = 'google_drive'
        AND media.media_kind = 'video'
        AND media.inclusion_status IN ('included_private', 'included_public')
        AND media.release_status IN ('draft_only', 'public_preview')
        AND media.automatic_publish = 0
        AND media.automatic_syndication = 0
        AND channel.slug IN ('pof-usa', 'hardy-rifles', 'archon-firearms', 'grayboe-rifle-stocks')
      ORDER BY media.id ASC
    `)
    .all<CanonicalDriveRow>();
  const databaseRows = rows.results;
  const expectedById = new Map(foundingDriveCanonicalItems.map((item) => [item.id, item]));
  if (
    databaseRows.length !== FOUNDING_DRIVE_CANONICAL_COUNT ||
    databaseRows.reduce((total, item) => total + Number(item.byteSize), 0) !==
      FOUNDING_DRIVE_CANONICAL_BYTES ||
    new Set(databaseRows.map((item) => item.sourceFileId)).size !==
      FOUNDING_DRIVE_CANONICAL_COUNT
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_CANONICAL_SELECTION_DRIFT",
      "The canonical founding-film selection changed and must be reviewed before transfer.",
      409,
    );
  }

  for (const row of databaseRows) {
    const expected = expectedById.get(row.id);
    if (
      !expected ||
      row.channelId !== expected.channelId ||
      row.channelSlug !== expected.channelSlug ||
      row.brandName !== expected.brandName ||
      row.sourceProvider !== "google_drive" ||
      row.sourceFileId !== expected.sourceFileId ||
      row.sourcePath !== expected.sourcePath ||
      row.title !== expected.title ||
      row.mimeType !== expected.mimeType ||
      Number(row.byteSize) !== Number(expected.byteSize) ||
      row.collection !== expected.collection ||
      row.inclusionStatus !== expected.inclusionStatus ||
      row.releaseStatus !== expected.releaseStatus ||
      Number(row.automaticPublish) !== 0 ||
      Number(row.automaticSyndication) !== 0 ||
      isPermanentlyExcludedDriveItem({
        sourceFileId: row.sourceFileId,
        path: row.sourcePath,
        title: row.title,
      }) ||
      Boolean(row.archiveAssetId) !== (expected.channelSlug === "pof-usa")
    ) {
      throw new GoogleDriveTransferError(
        "DRIVE_CANONICAL_IDENTITY_DRIFT",
        "A canonical film no longer matches the pinned founding-library manifest.",
        409,
      );
    }
  }

  const pending = databaseRows.filter((row) => !row.archiveAssetId);
  if (
    pending.length !== FOUNDING_DRIVE_PENDING_COUNT ||
    pending.reduce((total, row) => total + Number(row.byteSize), 0) !==
      FOUNDING_DRIVE_PENDING_BYTES
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_PENDING_SELECTION_DRIFT",
      "The private transfer set changed and must be reviewed before starting.",
      409,
    );
  }
  return { canonical: databaseRows, pending };
}

export async function currentGoogleDriveAccessToken(actor: string) {
  const db = getD1();
  const connection = await db
    .prepare(`
      SELECT status, current_secret_ref AS currentSecretRef,
             token_expires_at AS tokenExpiresAt
      FROM drive_transfer_connections
      WHERE id = ? AND organization_id = 'org_tngo' AND provider = 'google_drive'
      LIMIT 1
    `)
    .bind(FOUNDING_DRIVE_CONNECTION_ID)
    .first<{
      status: string;
      currentSecretRef: string | null;
      tokenExpiresAt: string | null;
    }>();
  if (!connection || connection.status !== "connected" || !connection.currentSecretRef) {
    throw new GoogleDriveTransferError(
      "DRIVE_CONNECTION_REQUIRED",
      "Connect the read-only Drive source before starting the private transfer.",
      409,
    );
  }
  try {
    const tokens = await readDriveTokenSecret(connection.currentSecretRef);
    if (
      typeof tokens.accessToken !== "string" ||
      typeof tokens.refreshToken !== "string" ||
      typeof tokens.expiresAt !== "string" ||
      typeof tokens.scope !== "string" ||
      !tokens.scope.split(/\s+/).includes(googleDriveScope())
    ) {
      throw new GoogleDriveTransferError(
        "DRIVE_TOKEN_INVALID",
        "The read-only Drive connection must be renewed.",
        409,
      );
    }
    if (new Date(tokens.expiresAt).getTime() > Date.now() + 2 * 60 * 1000) {
      return tokens.accessToken;
    }
    const refreshed = await refreshGoogleDriveToken(tokens.refreshToken);
    const secret = await prepareDriveTokenSecret({ actor, value: refreshed });
    const now = new Date().toISOString();
    const refreshedState = await db.batch([
      driveTokenSecretInsertStatement(db, secret),
      db
        .prepare(`
          UPDATE drive_transfer_connections
          SET current_secret_ref = ?, token_expires_at = ?, status = 'connected',
              last_verified_at = ?, last_error_code = NULL, updated_by = ?,
              updated_at = ?, version = version + 1
          WHERE id = ? AND organization_id = 'org_tngo'
            AND current_secret_ref = ?
        `)
        .bind(
          secret.id,
          refreshed.expiresAt,
          now,
          actor,
          now,
          FOUNDING_DRIVE_CONNECTION_ID,
          connection.currentSecretRef,
        ),
    ]);
    if (Number(refreshedState[1]?.meta.changes ?? 0) !== 1) {
      return currentGoogleDriveAccessToken(actor);
    }
    return refreshed.accessToken;
  } catch (reason) {
    if (reason instanceof GoogleDriveTransferError && reason.retryable) throw reason;
    const code = reason instanceof GoogleDriveTransferError ? reason.code : "DRIVE_TOKEN_OPEN_FAILED";
    await markGoogleDriveConnectionForReauthorization(actor, code);
    throw new GoogleDriveTransferError(
      "DRIVE_REAUTHORIZATION_REQUIRED",
      "The read-only Drive connection must be renewed.",
      409,
    );
  }
}

export async function markGoogleDriveConnectionForReauthorization(actor: string, code: string) {
  await getD1()
    .prepare(`
      UPDATE drive_transfer_connections
      SET status = 'reauthorization_required', last_error_code = ?,
          updated_by = ?, updated_at = ?, version = version + 1
      WHERE id = ? AND organization_id = 'org_tngo'
    `)
    .bind(code, actor, new Date().toISOString(), FOUNDING_DRIVE_CONNECTION_ID)
    .run();
}

export async function driveSourceSnapshotSha256(metadata: GoogleDriveSourceMetadata) {
  return sha256Hex(JSON.stringify({
    id: metadata.id,
    name: metadata.name,
    mimeType: metadata.mimeType,
    size: metadata.size,
    modifiedTime: metadata.modifiedTime,
    version: metadata.version,
    headRevisionId: metadata.headRevisionId,
    md5Checksum: metadata.md5Checksum,
    sha256Checksum: metadata.sha256Checksum,
    canDownload: metadata.canDownload,
    canReadRevisions: metadata.canReadRevisions,
    trashed: metadata.trashed,
  }));
}

export function assertDriveMetadataMatches(
  item: Pick<CanonicalDriveRow, "sourceFileId" | "sourcePath" | "mimeType" | "byteSize"> & {
    sourceFilename: string;
  },
  metadata: GoogleDriveSourceMetadata,
) {
  if (
    isPermanentlyExcludedDriveItem({
      sourceFileId: item.sourceFileId,
      path: item.sourcePath,
      title: item.sourceFilename,
    }) ||
    isPermanentlyExcludedDriveItem({
      sourceFileId: metadata.id,
      path: item.sourcePath,
      title: metadata.name,
    })
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_SOURCE_PERMANENTLY_EXCLUDED",
      "This source is permanently excluded from TNGO media migration.",
      409,
    );
  }
  if (
    !metadata.headRevisionId ||
    !metadata.canReadRevisions ||
    !metadata.sha256Checksum ||
    !/^[a-f0-9]{64}$/.test(metadata.sha256Checksum)
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_SOURCE_CHECKSUM_UNAVAILABLE",
      "This Drive master does not expose the immutable revision and SHA-256 evidence required for migration.",
      409,
    );
  }
  if (
    metadata.id !== item.sourceFileId ||
    metadata.name !== item.sourceFilename ||
    metadata.mimeType !== item.mimeType ||
    metadata.size !== Number(item.byteSize) ||
    metadata.trashed ||
    !metadata.canDownload ||
    !isAcceptedVideo(metadata.name, metadata.mimeType)
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_SOURCE_IDENTITY_MISMATCH",
      "The Drive source no longer matches the pinned canonical film identity.",
      409,
    );
  }
}

export function migrationErrorDetails(reason: unknown) {
  if (reason instanceof GoogleDriveTransferError) {
    return {
      code: reason.code,
      message: reason.message,
      status: reason.status,
      retryable: reason.retryable,
    };
  }
  const raw = reason instanceof Error ? reason.message : "DRIVE_TRANSFER_INTERRUPTED";
  const code = /^[A-Z0-9_]{3,80}$/.test(raw) ? raw : "DRIVE_TRANSFER_INTERRUPTED";
  return {
    code,
    message: "The private transfer was interrupted. Verified checkpoints remain safe.",
    status: 503,
    retryable: true,
  };
}
