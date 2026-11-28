import { env } from "cloudflare:workers";
import { randomToken } from "./crypto";

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";
const encoder = new TextEncoder();

export type GoogleDriveTokenResponse = {
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scope: string;
  tokenType: string;
};

export type GoogleDriveSourceMetadata = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string | null;
  version: string | null;
  headRevisionId: string | null;
  md5Checksum: string | null;
  sha256Checksum: string | null;
  canDownload: boolean;
  canReadRevisions: boolean;
  trashed: boolean;
  width: number | null;
  height: number | null;
  durationMillis: number | null;
};

export class GoogleDriveTransferError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 502,
    public readonly retryable = false,
    public readonly retryAfterMs = 0,
  ) {
    super(message);
  }
}

export function googleDriveOauthConfigured() {
  return Boolean(
    env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim() && env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim(),
  );
}

export function googleDriveScope() {
  return DRIVE_SCOPE;
}

export async function signGoogleDriveOauthCookie(stateId: string, verifier: string) {
  const payload = base64UrlEncode(encoder.encode(JSON.stringify({ stateId, verifier })));
  const signature = await oauthCookieSignature(payload);
  return `${payload}.${signature}`;
}

export async function verifyGoogleDriveOauthCookie(value: string) {
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra || payload.length > 1024 || signature.length !== 43) {
    return null;
  }
  const expected = await oauthCookieSignature(payload);
  if (!constantTimeEqual(signature, expected)) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(base64UrlDecode(payload))) as {
      stateId?: unknown;
      verifier?: unknown;
    };
    if (
      typeof parsed.stateId !== "string" ||
      !/^drive_oauth_[a-f0-9-]{36}$/i.test(parsed.stateId) ||
      typeof parsed.verifier !== "string" ||
      parsed.verifier.length < 43 ||
      parsed.verifier.length > 128
    )
      return null;
    return { stateId: parsed.stateId, verifier: parsed.verifier };
  } catch {
    return null;
  }
}

export async function createGoogleDrivePkce() {
  const verifier = randomToken(48);
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)) };
}

export function googleDriveAuthorizationUrl(input: {
  state: string;
  redirectUri: string;
  codeChallenge: string;
}) {
  const clientId = env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim();
  if (!clientId || !env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim()) {
    throw new GoogleDriveTransferError(
      "DRIVE_OAUTH_NOT_CONFIGURED",
      "The private Drive transfer connection is not configured.",
      503,
    );
  }
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    scope: DRIVE_SCOPE,
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export async function exchangeGoogleDriveCode(input: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
}) {
  const payload = await tokenRequest({
    code: input.code,
    code_verifier: input.codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: input.redirectUri,
  });
  if (!payload.refresh_token) {
    throw new GoogleDriveTransferError(
      "DRIVE_REFRESH_TOKEN_REQUIRED",
      "Google did not return the offline read-only credential required for a resumable transfer.",
      409,
    );
  }
  return tokenBundle(payload, payload.refresh_token);
}

export async function refreshGoogleDriveToken(refreshToken: string) {
  if (!refreshToken || refreshToken.length > 4096) {
    throw new GoogleDriveTransferError(
      "DRIVE_REFRESH_TOKEN_INVALID",
      "The read-only Drive connection must be renewed.",
      409,
    );
  }
  const payload = await tokenRequest({
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  return tokenBundle({ ...payload, scope: payload.scope || DRIVE_SCOPE }, refreshToken);
}

export async function readGoogleDriveAccountLabel(accessToken: string) {
  const response = await fetch(
    "https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)",
    {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const payload = await boundedJson<{ user?: { displayName?: string; emailAddress?: string } }>(
    response,
  );
  if (!response.ok) {
    throw driveResponseError(response.status, "DRIVE_ACCOUNT_READ_FAILED");
  }
  const email = payload.user?.emailAddress?.trim().toLowerCase() ?? "";
  const displayName = payload.user?.displayName?.trim() ?? "";
  return [displayName, email].filter(Boolean).join(" · ").slice(0, 240) || "Connected Google Drive";
}

export async function readGoogleDriveMetadata(
  accessToken: string,
  fileId: string,
): Promise<GoogleDriveSourceMetadata> {
  const url = new URL(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`);
  url.search = new URLSearchParams({
    supportsAllDrives: "true",
    fields:
      "id,name,mimeType,size,modifiedTime,version,headRevisionId,md5Checksum,sha256Checksum,trashed,capabilities(canDownload,canReadRevisions),videoMediaMetadata(width,height,durationMillis)",
  }).toString();
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await boundedJson<{
    id?: string;
    name?: string;
    mimeType?: string;
    size?: string;
    modifiedTime?: string;
    version?: string;
    headRevisionId?: string;
    md5Checksum?: string;
    sha256Checksum?: string;
    trashed?: boolean;
    capabilities?: { canDownload?: boolean; canReadRevisions?: boolean };
    videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string };
  }>(response);
  if (!response.ok) {
    throw driveResponseError(
      response.status,
      "DRIVE_METADATA_READ_FAILED",
      payload,
      response.headers.get("retry-after"),
    );
  }
  const size = Number(payload.size);
  if (
    payload.id !== fileId ||
    !payload.name ||
    !payload.mimeType ||
    !Number.isSafeInteger(size) ||
    size <= 0
  ) {
    throw new GoogleDriveTransferError(
      "DRIVE_METADATA_INVALID",
      "Google Drive returned incomplete source metadata.",
      409,
    );
  }
  const duration = Number(payload.videoMediaMetadata?.durationMillis);
  return {
    id: payload.id,
    name: payload.name,
    mimeType: payload.mimeType,
    size,
    modifiedTime: payload.modifiedTime ?? null,
    version: payload.version ?? null,
    headRevisionId: payload.headRevisionId ?? null,
    md5Checksum: payload.md5Checksum?.toLowerCase() ?? null,
    sha256Checksum: payload.sha256Checksum?.toLowerCase() ?? null,
    canDownload: payload.capabilities?.canDownload === true,
    canReadRevisions: payload.capabilities?.canReadRevisions === true,
    trashed: payload.trashed === true,
    width: positiveInteger(payload.videoMediaMetadata?.width),
    height: positiveInteger(payload.videoMediaMetadata?.height),
    durationMillis: Number.isSafeInteger(duration) && duration > 0 ? duration : null,
  };
}

export async function readGoogleDriveRange(input: {
  accessToken: string;
  fileId: string;
  revisionId: string;
  offset: number;
  length: number;
  totalSize: number;
}) {
  const end = input.offset + input.length - 1;
  const url = new URL(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}/revisions/${encodeURIComponent(input.revisionId)}`,
  );
  url.search = new URLSearchParams({ alt: "media" }).toString();
  const response = await fetch(url, {
    headers: {
      authorization: `Bearer ${input.accessToken}`,
      range: `bytes=${input.offset}-${end}`,
      "accept-encoding": "identity",
    },
    signal: AbortSignal.timeout(60_000),
  });
  const singleWholeFile = input.offset === 0 && input.length === input.totalSize;
  if (response.status !== 206 && !(response.status === 200 && singleWholeFile)) {
    if (response.status >= 400) {
      throw await driveResponseFailure(response, "DRIVE_RANGE_READ_FAILED");
    }
    response.body?.cancel().catch(() => undefined);
    throw driveResponseError(response.status, "DRIVE_RANGE_READ_FAILED");
  }
  const contentRange = response.headers.get("content-range") ?? "";
  if (
    response.status === 206 &&
    contentRange !== `bytes ${input.offset}-${end}/${input.totalSize}`
  ) {
    response.body?.cancel().catch(() => undefined);
    throw new GoogleDriveTransferError(
      "DRIVE_RANGE_IDENTITY_MISMATCH",
      "The Drive source returned a different byte range than requested.",
      409,
    );
  }
  const contentLengthHeader = response.headers.get("content-length");
  const declaredLength = contentLengthHeader === null ? null : Number(contentLengthHeader);
  if (
    declaredLength !== null &&
    Number.isFinite(declaredLength) &&
    declaredLength !== input.length
  ) {
    response.body?.cancel().catch(() => undefined);
    throw new GoogleDriveTransferError(
      "DRIVE_RANGE_LENGTH_MISMATCH",
      "The Drive source range length changed during transfer.",
      409,
    );
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength !== input.length) {
    throw new GoogleDriveTransferError(
      "DRIVE_RANGE_LENGTH_MISMATCH",
      "The Drive source range ended before its declared length.",
      409,
    );
  }
  return bytes;
}

async function tokenRequest(fields: Record<string, string>) {
  const clientId = env.GOOGLE_DRIVE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_DRIVE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new GoogleDriveTransferError(
      "DRIVE_OAUTH_NOT_CONFIGURED",
      "The private Drive transfer connection is not configured.",
      503,
    );
  }
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...fields }),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await boundedJson<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
  }>(response);
  if (!response.ok || !payload.access_token) {
    throw new GoogleDriveTransferError(
      "DRIVE_TOKEN_EXCHANGE_FAILED",
      "Google did not complete the secure read-only Drive connection.",
      response.status === 400 || response.status === 401 ? 409 : 502,
      response.status === 429 || response.status >= 500,
    );
  }
  return payload;
}

function tokenBundle(
  payload: {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
  },
  refreshToken: string,
): GoogleDriveTokenResponse {
  const granted = new Set((payload.scope ?? "").split(/\s+/).filter(Boolean));
  if (!granted.has(DRIVE_SCOPE)) {
    throw new GoogleDriveTransferError(
      "DRIVE_SCOPE_INCOMPLETE",
      "Google did not grant the required read-only Drive permission.",
      409,
    );
  }
  const expiresIn = Math.min(Math.max(Number(payload.expires_in ?? 3600), 60), 86_400);
  return {
    accessToken: payload.access_token ?? "",
    refreshToken,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    scope: payload.scope ?? "",
    tokenType: payload.token_type ?? "Bearer",
  };
}

async function boundedJson<T>(response: Response): Promise<T> {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 256 * 1024) {
    throw new GoogleDriveTransferError(
      "DRIVE_RESPONSE_INVALID",
      "Google returned an invalid Drive response.",
    );
  }
  const text = await response.text();
  if (text.length > 256 * 1024) {
    throw new GoogleDriveTransferError(
      "DRIVE_RESPONSE_INVALID",
      "Google returned an invalid Drive response.",
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new GoogleDriveTransferError(
      "DRIVE_RESPONSE_INVALID",
      "Google returned an invalid Drive response.",
    );
  }
}

async function driveResponseFailure(response: Response, fallbackCode: string) {
  let payload: unknown = null;
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (!Number.isFinite(contentLength) || contentLength <= 256 * 1024) {
    try {
      const text = await response.text();
      if (text.length <= 256 * 1024) payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  } else {
    response.body?.cancel().catch(() => undefined);
  }
  return driveResponseError(
    response.status,
    fallbackCode,
    payload,
    response.headers.get("retry-after"),
  );
}

function driveResponseError(
  status: number,
  fallbackCode: string,
  payload?: unknown,
  retryAfter?: string | null,
) {
  const reasons = driveErrorReasons(payload);
  const rateLimited =
    status === 429 ||
    [...reasons].some((reason) =>
      new Set([
        "ratelimitexceeded",
        "userratelimitexceeded",
        "dailylimitexceeded",
        "downloadquotaexceeded",
        "quotaexceeded",
        "backenderror",
      ]).has(reason),
    );
  if (rateLimited) {
    return new GoogleDriveTransferError(
      "DRIVE_RATE_LIMITED",
      "Google Drive temporarily rate-limited the read-only migration. The verified checkpoint is safe.",
      503,
      true,
      retryAfterMilliseconds(retryAfter),
    );
  }
  if (status === 401) {
    return new GoogleDriveTransferError(
      "DRIVE_REAUTHORIZATION_REQUIRED",
      "The read-only Drive connection must be renewed.",
      401,
    );
  }
  if (status === 403 || status === 404) {
    return new GoogleDriveTransferError(
      status === 404 ? "DRIVE_SOURCE_NOT_FOUND" : "DRIVE_SOURCE_NOT_DOWNLOADABLE",
      "The exact Drive source is unavailable to the read-only transfer connection.",
      409,
    );
  }
  return new GoogleDriveTransferError(
    fallbackCode,
    "Google Drive temporarily interrupted the private source transfer.",
    503,
    status === 429 || status >= 500,
  );
}

function driveErrorReasons(payload: unknown) {
  const output = new Set<string>();
  if (!payload || typeof payload !== "object") return output;
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") return output;
  const details = (error as { errors?: unknown }).errors;
  if (!Array.isArray(details)) return output;
  for (const detail of details) {
    if (detail && typeof detail === "object") {
      const reason = (detail as { reason?: unknown }).reason;
      if (typeof reason === "string") output.add(reason.trim().toLowerCase());
    }
  }
  return output;
}

function retryAfterMilliseconds(value: string | null | undefined) {
  if (!value) return 5_000;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0)
    return Math.min(300_000, Math.max(1_000, seconds * 1000));
  const timestamp = new Date(value).getTime();
  if (Number.isFinite(timestamp)) return Math.min(300_000, Math.max(1_000, timestamp - Date.now()));
  return 5_000;
}

function positiveInteger(value: number | undefined) {
  return Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : null;
}

function base64UrlEncode(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function oauthCookieSignature(payload: string) {
  const secret = env.TNGO_MEDIA_SOURCE_SIGNING_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new GoogleDriveTransferError(
      "DRIVE_OAUTH_COOKIE_SECRET_UNAVAILABLE",
      "The secure Drive callback is not configured.",
      503,
    );
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64UrlEncode(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload))),
  );
}

function constantTimeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}
