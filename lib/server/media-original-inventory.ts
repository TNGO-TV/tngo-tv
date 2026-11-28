import { logError } from "./log";
import { getD1 } from "../../db";
import { getMediaBucket } from "./storage";
type Original = {
  id: string;
  filename: string;
  kind: string;
  storage_key: string | null;
  byte_size: number | null;
  sha256: string | null;
  archive_provider: string;
  provider_asset_id: string | null;
  status: string;
  originalId?: string | null;
  originalStorageKey?: string | null;
  originalEtag?: string | null;
  originalChecksum?: string | null;
  originalChecksumAlgorithm?: string | null;
  originalVerifiedAt?: string | null;
  originalScopeKind?: string | null;
  originalScopeId?: string | null;
  originalBindingMatches?: number;
  archiveEtag?: string | null;
  archiveManifest?: string | null;
  archiveVerificationStatus?: string | null;
  archiveVerifiedAt?: string | null;
};
/** HEAD-only coverage audit. A processing-provider asset is never represented as a recoverable original. */
export async function inspectOriginals(organizationId: string, after: string) {
  const result = await getD1()
    .prepare(
      `SELECT a.id,a.filename,a.kind,a.storage_key,a.byte_size,a.sha256,a.archive_provider,a.provider_asset_id,a.status,
    r.original_id AS originalId,r.storage_key AS originalStorageKey,r.object_etag AS originalEtag,r.checksum AS originalChecksum,
    r.checksum_algorithm AS originalChecksumAlgorithm,r.verified_at AS originalVerifiedAt,
    r.scope_kind AS originalScopeKind,r.scope_id AS originalScopeId,
    CASE WHEN d.status='accepted' AND d.provider_asset_id=a.provider_asset_id
      AND r.filename=a.filename AND r.mime_type=a.mime_type AND r.byte_size=a.byte_size
      AND r.checksum_algorithm='sha256_part_manifest_v1'
      AND ((r.scope_kind='channel' AND EXISTS(SELECT 1 FROM media_uploads upload
        WHERE upload.asset_id=a.id AND upload.organization_id=a.organization_id AND upload.channel_id=r.scope_id
          AND upload.initiated_by=r.actor AND upload.filename=r.filename AND upload.mime_type=r.mime_type AND upload.byte_size=r.byte_size))
        OR (r.scope_kind='course' AND EXISTS(SELECT 1 FROM academy_media_uploads academy
        WHERE academy.asset_id=a.id AND academy.organization_id=a.organization_id AND academy.course_id=r.scope_id
          AND academy.created_by=r.actor AND academy.filename=r.filename AND academy.mime_type=r.mime_type AND academy.byte_size=r.byte_size)))
      THEN 1 ELSE 0 END AS originalBindingMatches,
    u.archive_etag AS archiveEtag,u.integrity_manifest_sha256 AS archiveManifest,u.archive_verification_status AS archiveVerificationStatus,u.archive_verified_at AS archiveVerifiedAt
    FROM media_assets a
    LEFT JOIN media_original_deliveries d ON d.asset_id=a.id AND d.organization_id=a.organization_id AND d.provider='cloudflare_stream'
    LEFT JOIN media_original_receipts r ON r.original_id=d.original_id AND r.organization_id=d.organization_id
    LEFT JOIN media_uploads u ON u.asset_id=a.id AND u.organization_id=a.organization_id
    WHERE a.organization_id=? AND (a.kind IN ('video','video_master','stream_source') OR a.archive_provider IN ('r2_owned','r2_private_test'))
      AND a.id>? ORDER BY a.id LIMIT 21`,
    )
    .bind(organizationId, after)
    .all<Original>();
  const selected = result.results.slice(0, 20);
  const items = [];
  for (const row of selected) {
    const ownedKey =
      row.originalStorageKey ||
      (row.archive_provider === "cloudflare_stream" ? null : row.storage_key);
    let presence = "no_object_key",
      actualBytes: number | null = null,
      objectIdentityMatches: boolean | null = null;
    if (ownedKey) {
      try {
        const object = await getMediaBucket().head(ownedKey);
        presence = object ? "present" : "absent";
        actualBytes = object?.size ?? null;
        if (!row.originalEtag && row.archiveEtag)
          objectIdentityMatches =
            !!object &&
            object.etag === row.archiveEtag &&
            object.customMetadata?.asset === row.id &&
            object.customMetadata?.organization === organizationId;
        if (row.originalEtag)
          objectIdentityMatches =
            !!object &&
            object.etag === row.originalEtag &&
            object.customMetadata?.original === row.originalId &&
            object.customMetadata?.organization === organizationId &&
            object.customMetadata?.scopeKind === row.originalScopeKind &&
            object.customMetadata?.scopeId === row.originalScopeId;
      } catch (error) {
        if (!(
          error instanceof Error &&
          (error.name === "AbortError" || error.name === "SyntaxError")
        ))
          logError("studio.originals.inspect", error);

        presence = "check_failed";
      }
    }
    const sizeMatches =
      actualBytes === null || row.byte_size === null ? null : actualBytes === row.byte_size;
    const checksumRecorded = [row.sha256, row.originalChecksum, row.archiveManifest].some(
      (value) => typeof value === "string" && /^[a-f0-9]{64}$/i.test(value),
    );
    const retentionStatus = row.originalId
      ? row.originalBindingMatches !== 1
        ? "retained_original_binding_unverified"
        : presence === "present" &&
            sizeMatches === true &&
            objectIdentityMatches === true &&
            checksumRecorded
          ? "verified_owned_original"
          : "original_missing_or_changed"
      : row.archive_provider === "cloudflare_stream"
        ? "provider_only_original_missing"
        : presence === "present" &&
            sizeMatches === true &&
            objectIdentityMatches === true &&
            checksumRecorded &&
            row.archiveVerificationStatus === "verified" &&
            row.archiveVerifiedAt
          ? "legacy_verified_archive"
          : "archive_evidence_incomplete";
    items.push({
      ...row,
      presence,
      actualBytes,
      sizeMatches,
      objectIdentityMatches,
      checksumRecorded,
      retentionStatus,
    });
  }
  return {
    checkedAt: new Date().toISOString(),
    items,
    nextAfter: result.results.length > 20 ? selected.at(-1)!.id : null,
    checksumRecomputed: false,
  };
}
