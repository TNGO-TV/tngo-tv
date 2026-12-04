import { env } from "cloudflare:workers";

const encoder = new TextEncoder();
const EXISTING_STREAM_ORIGINS = ["tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"] as const;

export const STREAM_ALLOWED_ORIGINS = [
  ...EXISTING_STREAM_ORIGINS,
  "academy.tngo.tv",
  "brands.tngo.tv",
  "creators.tngo.tv",
] as const;

export type StreamVideo = {
  uid: string;
  creator?: string | null;
  readyToStream?: boolean;
  modified?: string;
  uploadExpiry?: string;
  size?: number;
  duration?: number;
  input?: { width?: number; height?: number };
  status?: {
    state?: string;
    pctComplete?: string | number;
    errorReasonCode?: string;
    errorReasonText?: string;
  };
  meta?: Record<string, unknown>;
  allowedOrigins?: string[];
  requireSignedURLs?: boolean;
};

type StreamEnvelope<T> = {
  success: boolean;
  result: T;
  errors?: Array<{ code?: number }>;
};

type StreamOperation = "LIST" | "COPY" | "GET" | "EDIT" | "TOKEN" | "DIRECT" | "DELETE" | "LIVE";

export type DirectStreamUpload = {
  uid: string;
  uploadUrl: string;
  expiresAt: string;
};

function streamConfiguration() {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "";
  const apiToken = env.CLOUDFLARE_STREAM_API_TOKEN?.trim() ?? "";
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(accountId) || apiToken.length < 20) {
    throw new Error("STREAM_PROVIDER_NOT_CONFIGURED");
  }
  return { accountId, apiToken };
}

export function assertStreamProviderConfigured() {
  streamConfiguration();
  sourceSigningSecret();
  const webhookSecret = env.CLOUDFLARE_STREAM_WEBHOOK_SECRET?.trim() ?? "";
  const customerCode = env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim().toLowerCase() ?? "";
  if (webhookSecret.length < 16 || !/^[a-z0-9]{6,64}$/.test(customerCode)) {
    throw new Error("STREAM_PROVIDER_NOT_CONFIGURED");
  }
}

/** Signed playback is configured: Cloudflare Stream, or Mux signing (see mux-playback.ts). */
export function streamPlaybackConfigured() {
  const customerCode = env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim().toLowerCase() ?? "";
  const muxSigningKeyId = env.MUX_SIGNING_KEY_ID?.trim() ?? "";
  return (
    /^[a-z0-9]{6,64}$/.test(customerCode) ||
    (/^[A-Za-z0-9]{10,80}$/.test(muxSigningKeyId) &&
      (env.MUX_SIGNING_PRIVATE_KEY?.trim().length ?? 0) > 100)
  );
}

function streamRequestFailureCode(operation: StreamOperation, providerCode: unknown) {
  return typeof providerCode === "number" && Number.isSafeInteger(providerCode) && providerCode > 0
    ? `STREAM_${operation}_${providerCode}`
    : `STREAM_${operation}_REQUEST_FAILED`;
}

async function streamRequest<T>(operation: StreamOperation, path: string, init?: RequestInit) {
  const { accountId, apiToken } = streamConfiguration();
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/stream${path}`,
      {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(15_000),
        headers: {
          authorization: `Bearer ${apiToken}`,
          accept: "application/json",
          ...(init?.body ? { "content-type": "application/json" } : {}),
          ...init?.headers,
        },
      },
    );
  } catch {
    throw new Error(streamRequestFailureCode(operation, null));
  }
  let envelope: StreamEnvelope<T> | null = null;
  try {
    envelope = (await response.json()) as StreamEnvelope<T>;
  } catch {
    // Provider bodies are deliberately not reflected to callers.
  }
  if (!response.ok || !envelope?.success) {
    const providerCode = envelope?.errors?.[0]?.code;
    throw new Error(streamRequestFailureCode(operation, providerCode));
  }
  return envelope.result;
}

export function validStreamUid(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{32}$/i.test(value);
}

export type StreamLiveInput = {
  uid: string;
  rtmps?: { url?: string; streamKey?: string };
  enabled?: boolean;
  status?:
    | "connected"
    | "reconnected"
    | "reconnecting"
    | "client_disconnect"
    | "ttl_exceeded"
    | "failed_to_connect"
    | "failed_to_reconnect"
    | "new_configuration_accepted"
    | null;
  meta?: Record<string, unknown>;
};

export type StreamLiveOutput = { uid: string; enabled?: boolean };
export type StreamLiveLifecycle = { live?: boolean };
type StreamLiveInputList = { liveInputs?: StreamLiveInput[] };

export async function createDisabledStreamLiveInput(name: string, operationKey: string) {
  const input = await streamRequest<StreamLiveInput>("LIVE", "/live_inputs", {
    method: "POST",
    body: JSON.stringify({
      meta: { name: name.slice(0, 120), system: "tngo-broadcast-studio", operationKey },
      defaultCreator: "tngo-org_tngo",
      enabled: false,
      recording: {
        mode: "automatic",
        timeoutSeconds: 0,
        requireSignedURLs: true,
        allowedOrigins: STREAM_ALLOWED_ORIGINS,
      },
    }),
  });
  if (input.enabled !== false) throw new Error("STREAM_LIVE_INPUT_NOT_DISABLED");
  return input;
}

export async function getStreamLiveInput(uid: string) {
  if (!validStreamUid(uid)) throw new Error("STREAM_LIVE_INVALID_INPUT");
  return streamRequest<StreamLiveInput>("LIVE", `/live_inputs/${encodeURIComponent(uid)}`);
}

export async function listStreamLiveInputs() {
  const result = await streamRequest<StreamLiveInputList>("LIVE", "/live_inputs");
  if (!result || !Array.isArray(result.liveInputs))
    throw new Error("STREAM_LIVE_INVALID_INPUT_LIST");
  return result.liveInputs;
}

export async function listStreamLiveOutputs(inputUid: string) {
  if (!validStreamUid(inputUid)) throw new Error("STREAM_LIVE_INVALID_INPUT");
  return streamRequest<StreamLiveOutput[]>(
    "LIVE",
    `/live_inputs/${encodeURIComponent(inputUid)}/outputs`,
  );
}

export async function getStreamLiveInputLifecycle(inputUid: string) {
  if (!validStreamUid(inputUid)) throw new Error("STREAM_LIVE_INVALID_INPUT");
  const input = await getStreamLiveInput(inputUid);
  const connected = new Set(["connected", "reconnected", "reconnecting"]);
  return {
    live: input.enabled === false ? false : connected.has(input.status ?? "") ? true : undefined,
  } satisfies StreamLiveLifecycle;
}

export async function setStreamLiveInputEnabled(uid: string, enabled: boolean) {
  if (!validStreamUid(uid)) throw new Error("STREAM_LIVE_INVALID_INPUT");
  return streamRequest<StreamLiveInput>("LIVE", `/live_inputs/${encodeURIComponent(uid)}`, {
    method: "PUT",
    body: JSON.stringify({ enabled }),
  });
}

export async function createDisabledStreamLiveOutput(
  inputUid: string,
  url: string,
  streamKey: string,
) {
  if (!validStreamUid(inputUid) || !streamKey || streamKey.length > 500)
    throw new Error("STREAM_LIVE_INVALID_OUTPUT");
  return streamRequest<StreamLiveOutput>(
    "LIVE",
    `/live_inputs/${encodeURIComponent(inputUid)}/outputs`,
    {
      method: "POST",
      body: JSON.stringify({ url, streamKey, enabled: false }),
    },
  );
}

export async function setStreamLiveOutputEnabled(
  inputUid: string,
  outputUid: string,
  enabled: boolean,
) {
  if (!validStreamUid(inputUid) || !/^[a-zA-Z0-9_-]{8,32}$/.test(outputUid))
    throw new Error("STREAM_LIVE_INVALID_OUTPUT");
  return streamRequest<StreamLiveOutput>(
    "LIVE",
    `/live_inputs/${encodeURIComponent(inputUid)}/outputs/${encodeURIComponent(outputUid)}`,
    {
      method: "PUT",
      body: JSON.stringify({ enabled }),
    },
  );
}

export async function deleteStreamLiveOutput(inputUid: string, outputUid: string) {
  if (!validStreamUid(inputUid) || !/^[a-zA-Z0-9_-]{8,32}$/.test(outputUid)) return;
  await streamRequest<unknown>(
    "LIVE",
    `/live_inputs/${encodeURIComponent(inputUid)}/outputs/${encodeURIComponent(outputUid)}`,
    { method: "DELETE" },
  );
}

function base64Utf8(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function directUploadMetadata(entries: Array<[string, string | null]>) {
  return entries
    .map(([key, value]) => (value === null ? key : `${key} ${base64Utf8(value)}`))
    .join(",");
}

function safeDirectUploadUrl(value: string | null, endpoint: string) {
  if (!value) throw new Error("STREAM_DIRECT_INVALID_LOCATION");
  let parsed: URL;
  try {
    parsed = new URL(value, endpoint);
  } catch {
    throw new Error("STREAM_DIRECT_INVALID_LOCATION");
  }
  const hostname = parsed.hostname.toLowerCase();
  const trustedHost =
    hostname === "api.cloudflare.com" ||
    hostname === "upload.cloudflarestream.com" ||
    hostname === "upload.videodelivery.net" ||
    hostname.endsWith(".videodelivery.net");
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    !trustedHost
  ) {
    throw new Error("STREAM_DIRECT_INVALID_LOCATION");
  }
  return parsed.toString();
}

export async function createDirectStreamUpload(input: {
  assetId: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  expiresAt: string;
  maxDurationSeconds?: number;
}) {
  if (!/^asset_[a-f0-9-]{20,80}$/i.test(input.assetId)) {
    throw new Error("STREAM_DIRECT_INVALID_ASSET");
  }
  if (!Number.isSafeInteger(input.byteSize) || input.byteSize <= 0) {
    throw new Error("STREAM_DIRECT_INVALID_LENGTH");
  }
  const maximumDuration = input.maxDurationSeconds ?? 14_400;
  if (!Number.isSafeInteger(maximumDuration) || maximumDuration < 1 || maximumDuration > 36_000) {
    throw new Error("STREAM_DIRECT_INVALID_DURATION");
  }
  const expiry = new Date(input.expiresAt);
  if (Number.isNaN(expiry.getTime()) || expiry.getTime() <= Date.now()) {
    throw new Error("STREAM_DIRECT_INVALID_EXPIRY");
  }

  const { accountId, apiToken } = streamConfiguration();
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/stream?direct_user=true`;
  const uploadMetadata = directUploadMetadata([
    ["name", streamAssetName(input.assetId, 1)],
    ["filetype", input.mimeType],
    ["requiresignedurls", null],
    ["allowedorigins", JSON.stringify(STREAM_ALLOWED_ORIGINS)],
    ["maxDurationSeconds", String(maximumDuration)],
    ["expiry", expiry.toISOString()],
    ["tngoAssetId", input.assetId],
    ["tngoAttempt", "1"],
    ["system", "tngo-tv"],
    ["originalFilename", input.filename],
  ]);
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: {
        authorization: `Bearer ${apiToken}`,
        "Tus-Resumable": "1.0.0",
        "Upload-Length": String(input.byteSize),
        "Upload-Creator": "tngo-org_tngo",
        "Upload-Metadata": uploadMetadata,
      },
    });
  } catch {
    throw new Error(streamRequestFailureCode("DIRECT", null));
  }
  if (!response.ok) {
    throw new Error(
      streamRequestFailureCode("DIRECT", Number(response.headers.get("cf-error-code"))),
    );
  }
  const uid = response.headers.get("stream-media-id")?.trim().toLowerCase() ?? "";
  if (!validStreamUid(uid)) throw new Error("STREAM_DIRECT_INVALID_ASSET");
  const uploadUrl = safeDirectUploadUrl(response.headers.get("location"), endpoint);
  // Verify the provider's actual policy before handing a direct address to a creator.
  // TUS metadata alone is not proof that Stream applied the intended restrictions.
  const video = await getStreamVideo(uid);
  if (video.meta?.tngoAssetId !== input.assetId || video.creator !== "tngo-org_tngo") {
    throw new Error("STREAM_DIRECT_INVALID_ASSET");
  }
  await secureStreamVideo(video);
  return { uid, uploadUrl, expiresAt: expiry.toISOString() } satisfies DirectStreamUpload;
}

export async function deleteStreamVideo(uid: string) {
  if (!validStreamUid(uid)) return;
  await streamRequest<unknown>("DELETE", `/${encodeURIComponent(uid)}`, { method: "DELETE" });
}

export async function getDirectStreamUploadProgress(uploadUrl: string) {
  const endpoint = safeDirectUploadUrl(uploadUrl, "https://upload.videodelivery.net/");
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "HEAD",
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
      headers: { "Tus-Resumable": "1.0.0" },
    });
  } catch {
    throw new Error("STREAM_DIRECT_STATUS_REQUEST_FAILED");
  }
  if (!response.ok) throw new Error("STREAM_DIRECT_STATUS_REQUEST_FAILED");
  const offset = Number(response.headers.get("upload-offset"));
  const length = Number(response.headers.get("upload-length"));
  if (
    !Number.isSafeInteger(offset) ||
    !Number.isSafeInteger(length) ||
    offset < 0 ||
    length <= 0 ||
    offset > length
  ) {
    throw new Error("STREAM_DIRECT_INVALID_STATUS");
  }
  return { offset, length };
}

export function streamVideoReady(video: StreamVideo) {
  return (
    video.readyToStream === true &&
    video.status?.state === "ready" &&
    Number(video.status?.pctComplete ?? 0) >= 100
  );
}

// Existing signed assets remain ready while new uploads and explicit reconciliation
// use the full list of playback hosts.
export function streamVideoPlaybackPolicyValid(
  video: StreamVideo,
  origins: readonly string[] = EXISTING_STREAM_ORIGINS,
) {
  return (
    video.requireSignedURLs === true &&
    Array.isArray(video.allowedOrigins) &&
    origins.every((origin) => video.allowedOrigins!.includes(origin))
  );
}

function streamAssetName(assetId: string, attempt: number) {
  return attempt <= 1 ? `tngo:${assetId}` : `tngo:${assetId}:attempt:${attempt}`;
}

export async function findExistingStreamVideo(assetId: string, attempt = 1) {
  const name = streamAssetName(assetId, attempt);
  const query = new URLSearchParams({ video_name: name, creator: "tngo-org_tngo" });
  const videos = await streamRequest<StreamVideo[]>("LIST", `?${query.toString()}`);
  return (
    videos.find(
      (video) =>
        validStreamUid(video.uid) &&
        video.creator === "tngo-org_tngo" &&
        video.meta?.name === name &&
        video.meta?.tngoAssetId === assetId,
    ) ?? null
  );
}

export type StreamOriginalDelivery = {
  deliveryId: string;
  originalId: string;
  checksum: string;
  byteSize: number;
};
function originalDeliveryMetadata(original: StreamOriginalDelivery) {
  if (
    !/^delivery_[a-f0-9-]{36}$/.test(original.deliveryId) ||
    !/^original_[a-f0-9-]{36}$/.test(original.originalId) ||
    !/^[a-f0-9]{64}$/.test(original.checksum) ||
    !Number.isSafeInteger(original.byteSize) ||
    original.byteSize < 1 ||
    original.byteSize > 21474836480
  )
    throw new Error("STREAM_ORIGINAL_IDENTITY_INVALID");
  return {
    tngoDeliveryId: original.deliveryId,
    tngoOriginalId: original.originalId,
    tngoOriginalChecksum: original.checksum,
    tngoOriginalByteSize: String(original.byteSize),
  };
}

/** A lost acknowledgement can only adopt one exact retained-original job.
 * No match is ambiguous, not permission to send another copy request. */
export async function findOriginalStreamVideo(assetId: string, original: StreamOriginalDelivery) {
  const metadata = originalDeliveryMetadata(original),
    name = streamAssetName(assetId, 1);
  const query = new URLSearchParams({ video_name: name, creator: "tngo-org_tngo" });
  const videos = await streamRequest<StreamVideo[]>("LIST", `?${query.toString()}`);
  if (!Array.isArray(videos)) throw new Error("STREAM_ORIGINAL_LOOKUP_INVALID");
  const candidates = videos.filter(
    (video) => video && video.creator === "tngo-org_tngo" && video.meta?.tngoAssetId === assetId,
  );
  if (candidates.length > 1) throw new Error("STREAM_ORIGINAL_LOOKUP_AMBIGUOUS");
  const video = candidates[0];
  if (!video) return null;
  if (
    !validStreamUid(video.uid) ||
    video.meta?.name !== name ||
    video.meta?.tngoAttempt !== "1" ||
    Object.entries(metadata).some(([key, value]) => video.meta?.[key] !== value)
  )
    throw new Error("STREAM_ORIGINAL_IDENTITY_MISMATCH");
  return video;
}

export async function copyAssetToStream(
  assetId: string,
  sourceUrl: string,
  attempt = 1,
  original?: StreamOriginalDelivery,
) {
  const name = streamAssetName(assetId, attempt);
  const video = await streamRequest<StreamVideo>("COPY", "/copy", {
    method: "POST",
    body: JSON.stringify({
      input: sourceUrl,
      creator: "tngo-org_tngo",
      meta: {
        name,
        tngoAssetId: assetId,
        tngoAttempt: String(attempt),
        system: "tngo-tv",
        ...(original ? originalDeliveryMetadata(original) : {}),
      },
      allowedOrigins: STREAM_ALLOWED_ORIGINS,
      requireSignedURLs: true,
    }),
  });
  if (!validStreamUid(video.uid)) throw new Error("STREAM_PROVIDER_INVALID_ASSET");
  return video;
}

export async function getStreamVideo(uid: string) {
  if (!validStreamUid(uid)) throw new Error("STREAM_PROVIDER_INVALID_ASSET");
  const video = await streamRequest<StreamVideo>("GET", `/${encodeURIComponent(uid)}`);
  if (!validStreamUid(video.uid) || video.uid.toLowerCase() !== uid.toLowerCase()) {
    throw new Error("STREAM_PROVIDER_INVALID_ASSET");
  }
  return video;
}

export async function secureStreamVideo(video: StreamVideo) {
  if (!validStreamUid(video.uid)) throw new Error("STREAM_PROVIDER_INVALID_ASSET");
  if (streamVideoPlaybackPolicyValid(video, STREAM_ALLOWED_ORIGINS)) return video;
  const secured = await streamRequest<StreamVideo>("EDIT", `/${encodeURIComponent(video.uid)}`, {
    method: "POST",
    body: JSON.stringify({
      uid: video.uid,
      allowedOrigins: STREAM_ALLOWED_ORIGINS,
      requireSignedURLs: true,
    }),
  });
  if (
    !validStreamUid(secured.uid) ||
    secured.uid.toLowerCase() !== video.uid.toLowerCase() ||
    !streamVideoPlaybackPolicyValid(secured, STREAM_ALLOWED_ORIGINS)
  ) {
    throw new Error("STREAM_PROVIDER_SECURITY_POLICY_MISMATCH");
  }
  return secured;
}

export function streamAssetPlaybackConfigured(uid: string) {
  if (!validStreamUid(uid)) return false;
  streamConfiguration();
  return /^[a-z0-9]{6,64}$/.test(env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim().toLowerCase() ?? "");
}

export async function createStreamPlaybackToken(uid: string) {
  if (!validStreamUid(uid)) throw new Error("STREAM_PROVIDER_INVALID_ASSET");
  // Long enough for feature programming, while remaining a short-lived token
  // scoped to this single Stream asset rather than a permanent public URL.
  const expiresAt = Math.floor(Date.now() / 1000) + 2 * 60 * 60;
  const result = await streamRequest<{ token?: string }>(
    "TOKEN",
    `/${encodeURIComponent(uid)}/token`,
    {
      method: "POST",
      body: JSON.stringify({ exp: expiresAt, downloadable: false }),
    },
  );
  const token = result.token?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    throw new Error("STREAM_PROVIDER_INVALID_TOKEN");
  }
  return token;
}

function bytesToHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToHex(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

export function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function sourceSigningSecret() {
  const secret = env.TNGO_MEDIA_SOURCE_SIGNING_SECRET?.trim() ?? "";
  if (secret.length < 32) throw new Error("STREAM_SOURCE_SIGNING_NOT_CONFIGURED");
  return secret;
}

export async function createStreamSourceSignature(assetId: string, expiresAt: number) {
  return hmacHex(sourceSigningSecret(), `${assetId}.${expiresAt}`);
}

export async function verifyStreamSourceSignature(
  assetId: string,
  expiresAt: number,
  signature: string,
) {
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + 48 * 60 * 60) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = await createStreamSourceSignature(assetId, expiresAt);
  return constantTimeEqual(expected, signature.toLowerCase());
}

export async function verifyStreamWebhook(rawBody: string, signatureHeader: string | null) {
  const secret = env.CLOUDFLARE_STREAM_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret || !signatureHeader) return false;
  const values = new Map(
    signatureHeader.split(",").map((part) => {
      const [key, ...rest] = part.trim().split("=");
      return [key, rest.join("=")];
    }),
  );
  const timestamp = Number(values.get("time"));
  const signature = values.get("sig1") ?? "";
  if (
    !Number.isSafeInteger(timestamp) ||
    Math.abs(Math.floor(Date.now() / 1000) - timestamp) > 300
  ) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = await hmacHex(secret, `${timestamp}.${rawBody}`);
  return constantTimeEqual(expected, signature.toLowerCase());
}

export function streamSignedHlsUrl(token: string) {
  const customerCode = env.CLOUDFLARE_STREAM_CUSTOMER_CODE?.trim().toLowerCase() ?? "";
  if (
    !streamPlaybackConfigured() ||
    !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)
  ) {
    throw new Error("STREAM_PLAYBACK_NOT_CONFIGURED");
  }
  return `https://customer-${customerCode}.cloudflarestream.com/${token}/manifest/video.m3u8`;
}
