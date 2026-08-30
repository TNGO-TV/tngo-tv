export type ArchiveIdentityFailure =
  | ""
  | "archive_size_mismatch"
  | "archive_metadata_mismatch";

export function isMissingMultipartUpload(reason: unknown) {
  const record = reason as { name?: string; message?: string };
  return /NoSuchUpload|multipart upload.*(?:missing|not found|does not exist)/i.test(
    `${record?.name ?? ""} ${record?.message ?? ""}`,
  );
}

export function canReverifyArchiveIdentity(status: string, failureCode: string | null) {
  return status === "integrity_quarantined" && failureCode === "archive_metadata_mismatch";
}

export function archiveIdentityFailure(
  archived: Pick<R2Object, "size" | "customMetadata">,
  expected: { byteSize: number; organizationId: string; assetId: string },
): ArchiveIdentityFailure {
  if (archived.size !== expected.byteSize) return "archive_size_mismatch";
  const metadata = archived.customMetadata;
  return metadata?.organization !== expected.organizationId || metadata?.asset !== expected.assetId
    ? "archive_metadata_mismatch"
    : "";
}

export async function resolveMultipartArchive(
  bucket: R2Bucket,
  input: {
    storageKey: string;
    providerUploadId: string;
    parts: R2UploadedPart[];
  },
) {
  const existing = await bucket.head(input.storageKey);
  if (existing) return existing;

  const multipart = bucket.resumeMultipartUpload(input.storageKey, input.providerUploadId);
  try {
    await multipart.complete(input.parts);
  } catch (reason) {
    if (!isMissingMultipartUpload(reason)) throw reason;
    return bucket.head(input.storageKey);
  }

  const archived = await bucket.head(input.storageKey);
  if (!archived) {
    throw new Error(
      "R2 multipart completion succeeded but the completed object was not readable by key.",
    );
  }
  return archived;
}
