/** A verified, TNGO-retained original that Mux may fetch through a short-lived signed URL. */
export type RetainedOriginalReference = {
  originalId: string;
  organizationId: string;
  byteSize: number;
  checksumAlgorithm: "sha256_part_manifest_v1";
  checksum: string;
};

export function assertRetainedOriginal(original: RetainedOriginalReference): RetainedOriginalReference {
  if (
    !/^original_[a-f0-9-]{36}$/.test(original.originalId) ||
    !original.organizationId ||
    !Number.isSafeInteger(original.byteSize) ||
    original.byteSize < 1 ||
    original.checksumAlgorithm !== "sha256_part_manifest_v1" ||
    !/^[a-f0-9]{64}$/.test(original.checksum)
  )
    throw new Error("VERIFIED_ORIGINAL_REQUIRED");
  return { ...original };
}
