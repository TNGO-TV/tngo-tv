import { logError } from "./log";
import { createStreamPlaybackToken, getStreamVideo, streamSignedHlsUrl } from "./cloudflare-stream";

export type RecordedVideoProvider = "cloudflare_stream";

/** Resolve these references only after the caller's scope, review and access checks. */
export type RecordedVideoPlaybackReference = {
  provider: RecordedVideoProvider;
  assetId: string;
  providerAssetId: string;
  accessPolicy: "signed_required";
};

export type RecordedVideoPlayback = { manifestUrl: string };

type PlaybackErrorCode =
  | "RECORDED_VIDEO_PROVIDER_UNSUPPORTED"
  | "RECORDED_VIDEO_REFERENCE_INVALID"
  | "RECORDED_VIDEO_VERIFICATION_FAILED"
  | "RECORDED_VIDEO_PROVIDER_UNAVAILABLE";

export class RecordedVideoPlaybackError extends Error {
  constructor(readonly code: PlaybackErrorCode) {
    super(code);
    this.name = "RecordedVideoPlaybackError";
  }
}

/**
 * Provider-only playback issuance, not viewer authorization or publication.
 * Stream is deliberately the only enabled provider. Preserve its existing
 * signed URL builder, asset checks and token lifetime; never accept a caller URL.
 */
export async function issueRecordedVideoPlayback(
  reference: RecordedVideoPlaybackReference,
): Promise<RecordedVideoPlayback> {
  if (!reference || typeof reference !== "object") {
    throw new RecordedVideoPlaybackError("RECORDED_VIDEO_REFERENCE_INVALID");
  }
  if (reference.provider !== "cloudflare_stream") {
    throw new RecordedVideoPlaybackError("RECORDED_VIDEO_PROVIDER_UNSUPPORTED");
  }
  if (
    reference.accessPolicy !== "signed_required" ||
    typeof reference.assetId !== "string" ||
    !reference.assetId.trim() ||
    typeof reference.providerAssetId !== "string" ||
    !reference.providerAssetId.trim()
  ) {
    throw new RecordedVideoPlaybackError("RECORDED_VIDEO_REFERENCE_INVALID");
  }

  try {
    const video = await getStreamVideo(reference.providerAssetId);
    if (
      video.uid !== reference.providerAssetId ||
      video.meta?.tngoAssetId !== reference.assetId ||
      !video.readyToStream ||
      video.requireSignedURLs !== true
    ) {
      throw new RecordedVideoPlaybackError("RECORDED_VIDEO_VERIFICATION_FAILED");
    }
    const token = await createStreamPlaybackToken(reference.providerAssetId);
    return { manifestUrl: streamSignedHlsUrl(token) };
  } catch (reason) {
    if (reason instanceof RecordedVideoPlaybackError) throw reason;
    const failure = reason as { name?: string; status?: number } | null;
    if (
      failure?.name !== "AbortError" &&
      !(failure?.status !== undefined && failure.status >= 400 && failure.status < 500)
    ) {
      logError("public.watch.sign", reason);
    }
    // Provider errors and URLs can contain sensitive values; do not relay them.
    throw new RecordedVideoPlaybackError("RECORDED_VIDEO_PROVIDER_UNAVAILABLE");
  }
}
