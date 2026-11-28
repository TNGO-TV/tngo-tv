import { getD1 } from "../../db";
import { creatorPublicationMedia } from "./creator-submissions";

const digest = (field: string) =>
  `(length(${field})=64 AND lower(${field}) NOT GLOB '*[^0-9a-f]*')`;
const retainedReceipt = `FROM media_original_deliveries delivery
 JOIN media_original_receipts receipt ON receipt.original_id=delivery.original_id AND receipt.organization_id=delivery.organization_id
 JOIN media_original_uploads original ON original.id=receipt.original_id AND original.organization_id=receipt.organization_id
 WHERE delivery.asset_id=asset.id AND delivery.organization_id=asset.organization_id
 AND delivery.provider=asset.video_provider AND delivery.provider IN ('cloudflare_stream','mux') AND delivery.status='accepted' AND delivery.provider_asset_id=asset.provider_asset_id
 AND receipt.scope_kind='channel' AND receipt.scope_id=media.channel_id AND receipt.actor=upload.initiated_by
 AND receipt.byte_size=asset.byte_size AND receipt.byte_size=upload.byte_size AND receipt.byte_size>0
 AND receipt.filename=asset.filename AND receipt.filename=upload.filename
 AND receipt.mime_type=asset.mime_type AND receipt.mime_type=upload.mime_type
 AND receipt.checksum_algorithm='sha256_part_manifest_v1' AND ${digest("receipt.checksum")}
 AND length(trim(receipt.storage_key))>0 AND length(trim(receipt.object_etag))>0
 AND original.status='verified' AND original.scope_kind=receipt.scope_kind AND original.scope_id=receipt.scope_id
 AND original.actor=receipt.actor AND original.storage_key=receipt.storage_key AND original.object_etag=receipt.object_etag
 AND original.byte_size=receipt.byte_size AND original.filename=receipt.filename AND original.mime_type=receipt.mime_type
 AND original.manifest_sha256=receipt.checksum AND original.verified_at=receipt.verified_at`;
const legacyArchive = `(asset.kind='video_master' AND asset.archive_provider='r2_owned'
 AND upload.status='archive_validated' AND upload.archive_verification_status='verified'
 AND length(trim(upload.archive_verified_at))>0 AND length(trim(upload.archive_etag))>0
 AND length(trim(asset.storage_key))>0 AND asset.storage_key=upload.storage_key
 AND asset.byte_size>0 AND asset.byte_size=upload.byte_size
 AND (${digest("asset.sha256")} OR ${digest("upload.integrity_manifest_sha256")}))`;

/** Recorded owned-original evidence only; never performs a bucket/provider call on public playback. */
export const creatorRetainedOriginalSql = `(EXISTS(SELECT 1 ${retainedReceipt}) OR ${legacyArchive})`;
const custodyFingerprint = `CASE WHEN EXISTS(SELECT 1 ${retainedReceipt}) THEN
 (SELECT json_object('kind','immutable_original','originalId',receipt.original_id,'storageKey',receipt.storage_key,
 'objectEtag',receipt.object_etag,'byteSize',receipt.byte_size,'filename',receipt.filename,'mimeType',receipt.mime_type,
 'checksumAlgorithm',receipt.checksum_algorithm,'checksum',receipt.checksum,'verifiedAt',receipt.verified_at,
 'deliveryId',delivery.id,'providerAssetId',delivery.provider_asset_id) ${retainedReceipt})
 ELSE json_object('kind','verified_legacy_r2','storageKey',asset.storage_key,'objectEtag',upload.archive_etag,
 'byteSize',asset.byte_size,'assetSha256',asset.sha256,'partManifestSha256',upload.integrity_manifest_sha256,
 'verifiedAt',upload.archive_verified_at) END`;

/** The published snapshot pins the exact receipt/object alongside the existing reviewed media/rights fingerprint. */
export const creatorPublicationFingerprintSql = `json_object('media',json(${creatorPublicationMedia.fingerprintSql}),
 'retainedOriginal',json(${custodyFingerprint}))`;
export async function getCreatorPublicationCustody(channelId: string, mediaId: string) {
  const row = await getD1()
    .prepare(
      `SELECT ${creatorPublicationFingerprintSql} AS fingerprint
 ${creatorPublicationMedia.joins} WHERE media.organization_id='org_tngo' AND media.channel_id=? AND media.id=?
 AND ${creatorRetainedOriginalSql} LIMIT 1`,
    )
    .bind(channelId, mediaId)
    .first<{ fingerprint: string }>();
  return row?.fingerprint ?? null;
}
