export const VIDEO_PROVIDERS = ["cloudflare_stream","mux","bunny_stream","aws_mediaconvert"] as const;
export type VideoProvider = typeof VIDEO_PROVIDERS[number];
export type RetainedOriginalReference = {
  originalId: string; organizationId: string; byteSize: number;
  checksumAlgorithm: "sha256_part_manifest_v1"; checksum: string;
};
export type VideoProviderPlan = {
  provider: VideoProvider; original: RetainedOriginalReference;
  input: "private_signed_https" | "private_header_https" | "private_s3"; playback: "signed";
  publication: "private_review_required"; regions: readonly ["north_america","asia_early","owner_selected"];
  execution: "existing_connection" | "configuration_required";
};
/** Data tariffs and geographic performance are deliberately not inferred from provider marketing. */
export function planVideoDelivery(provider: VideoProvider, original: RetainedOriginalReference): VideoProviderPlan {
  if(!VIDEO_PROVIDERS.includes(provider)||!/^original_[a-f0-9-]{36}$/.test(original.originalId)||!original.organizationId
    ||!Number.isSafeInteger(original.byteSize)||original.byteSize<1||original.checksumAlgorithm!=="sha256_part_manifest_v1"||!/^[a-f0-9]{64}$/.test(original.checksum))
    throw new Error("VERIFIED_ORIGINAL_REQUIRED");
  return {provider,original:{...original},input:provider==="aws_mediaconvert"?"private_s3":provider==="bunny_stream"?"private_header_https":"private_signed_https",
    playback:"signed",publication:"private_review_required",regions:["north_america","asia_early","owner_selected"],
    execution:provider==="cloudflare_stream"?"existing_connection":"configuration_required"};
}
