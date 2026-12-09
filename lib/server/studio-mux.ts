import { prepareMuxIngest } from "./mux-ingest-plan";
import { uploadStandardProblem } from "../domain/upload-standard";
import type { RetainedOriginalReference } from "../domain/video-providers";

/** Keys pasted from a .env file often keep quotes or a trailing newline; Mux then answers 401. */
const cleanMuxCredential = (value: string | undefined) =>
  value?.trim().replace(/^(["'`])([\s\S]*)\1$/, "$2").trim();

export type StudioMuxAsset = {
  id: string;
  status: string;
  passthrough?: string;
  duration?: number;
  playback_ids?: Array<{ id: string; policy: string }>;
  tracks?: Array<{ type: string; max_width?: number; max_height?: number }>;
};

/** Provider boundary is injectable for local checks; credentials never enter client metadata. */
export interface StudioMux {
  ingest(
    original: RetainedOriginalReference,
    assetId: string,
    signedSource: string,
  ): Promise<StudioMuxAsset>;
  asset(id: string): Promise<StudioMuxAsset>;
}

type Credentials = { tokenId?: string; tokenSecret?: string };
const muxId = /^[A-Za-z0-9]{10,80}$/;

export function createStudioMux(
  credentials: Credentials,
  fetcher: typeof fetch = fetch,
): StudioMux {
  credentials = {
    tokenId: cleanMuxCredential(credentials.tokenId),
    tokenSecret: cleanMuxCredential(credentials.tokenSecret),
  };
  async function request(path: string, body?: object): Promise<StudioMuxAsset> {
    if (!credentials.tokenId || !credentials.tokenSecret)
      throw new Error("MUX_INGEST_NOT_CONFIGURED");
    const response = await fetcher(`https://api.mux.com/video/v1/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        authorization: `Basic ${btoa(`${credentials.tokenId}:${credentials.tokenSecret}`)}`,
        "content-type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
    // Provider bodies may contain signed URLs; do not expose them in errors or logs.
    if (!response.ok) {
      // Status and Mux's error type only: enough to tell bad keys from a bad request.
      const type = await response
        .json()
        .then((value) => (value as { error?: { type?: unknown } } | null))
        .then((value) =>
          typeof value?.error?.type === "string" ? value.error.type.slice(0, 40) : "unknown",
        )
        .catch(() => "unreadable");
      console.error(JSON.stringify({ event: "studio.mux.request_failed", status: response.status, type }));
      // A 4xx answer means Mux refused the request and created nothing, so it is safe to send again.
      throw new Error(response.status >= 400 && response.status < 500 ? "MUX_REFUSED" : "MUX_UNAVAILABLE");
    }
    const result = (await response.json()) as { data?: StudioMuxAsset };
    if (!result.data || !muxId.test(result.data.id)) throw new Error("MUX_RECEIPT_INVALID");
    return result.data;
  }
  return {
    async ingest(original, assetId, signedSource) {
      const plan = prepareMuxIngest(original, assetId, signedSource);
      return request("assets", plan.body);
    },
    asset(id) {
      if (!muxId.test(id)) throw new Error("MUX_ASSET_INVALID");
      return request(`assets/${encodeURIComponent(id)}`);
    },
  };
}

/** Provider measurements, signed policy and exact retained-original identity gate readiness. */
export function studioMuxReady(
  asset: StudioMuxAsset,
  originalId: string,
  assetId: string,
  format: "film" | "story",
) {
  if (asset.status !== "ready") return null;
  if (asset.passthrough !== JSON.stringify({ assetId, originalId }))
    throw new Error("MUX_IDENTITY_MISMATCH");
  const video = asset.tracks?.find((track) => track.type === "video");
  const width = video?.max_width ?? null;
  const height = video?.max_height ?? null;
  const duration = asset.duration;
  if (
    typeof duration !== "number" ||
    !Number.isFinite(duration) ||
    duration <= 0 ||
    duration > 14_400
  )
    throw new Error("MUX_DURATION_INVALID");
  const problem = uploadStandardProblem(format, width, height, duration);
  if (problem) throw new Error(problem);
  const playback = asset.playback_ids?.find(
    (item) => item.policy === "signed" && muxId.test(item.id),
  );
  if (!playback || asset.playback_ids?.some((item) => item.policy !== "signed"))
    throw new Error("MUX_SIGNED_PLAYBACK_REQUIRED");
  return {
    muxAssetId: asset.id,
    playbackId: playback.id,
    width,
    height,
    durationMs: Math.round(duration * 1000),
  };
}
