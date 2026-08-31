import { env } from "cloudflare:workers";

const YOUTUBE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.upload",
  "https://www.googleapis.com/auth/youtube.readonly",
] as const;

const encoder = new TextEncoder();

export type YoutubeTokenBundle = {
  accessToken: string;
  refreshToken?: string;
  expiresAt: string;
  scope: string;
  tokenType: string;
};

export type YoutubeChannelIdentity = {
  id: string;
  title: string;
  handle: string | null;
  thumbnailUrl: string | null;
};

export class YoutubeIntegrationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 502,
  ) {
    super(message);
  }
}

export function youtubeOauthConfigured() {
  return Boolean(
    env.YOUTUBE_OAUTH_CLIENT_ID?.trim() && env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim(),
  );
}

export function youtubeScopes() {
  return [...YOUTUBE_SCOPES];
}

export function youtubeGrantedCapabilities(scope: string) {
  const granted = new Set(scope.split(/\s+/).filter(Boolean));
  const missing = YOUTUBE_SCOPES.filter((required) => !granted.has(required));
  if (missing.length > 0) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_SCOPE_INCOMPLETE",
      "The Google account did not grant the permissions required to identify and upload to its YouTube channel.",
      409,
    );
  }
  return ["vod_upload"] as const;
}

export async function createPkcePair() {
  const verifier = base64UrlEncode(crypto.getRandomValues(new Uint8Array(48)));
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return { verifier, challenge: base64UrlEncode(new Uint8Array(digest)) };
}

export function youtubeAuthorizationUrl(input: {
  state: string;
  redirectUri: string;
  codeChallenge: string;
}) {
  const clientId = env.YOUTUBE_OAUTH_CLIENT_ID?.trim();
  if (!clientId || !env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim()) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_OAUTH_NOT_CONFIGURED",
      "YouTube account linking is awaiting the TNGO OAuth configuration.",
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
    include_granted_scopes: "true",
    scope: YOUTUBE_SCOPES.join(" "),
    state: input.state,
    code_challenge: input.codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export async function exchangeYoutubeCode(input: {
  code: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<YoutubeTokenBundle> {
  const clientId = env.YOUTUBE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.YOUTUBE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_OAUTH_NOT_CONFIGURED",
      "YouTube account linking is awaiting the TNGO OAuth configuration.",
      503,
    );
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: input.code,
      code_verifier: input.codeVerifier,
      grant_type: "authorization_code",
      redirect_uri: input.redirectUri,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await safeJson<{
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    token_type?: string;
  }>(response);
  if (!response.ok || !payload.access_token) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_TOKEN_EXCHANGE_FAILED",
      "YouTube did not complete the secure account connection.",
    );
  }

  const expiresIn = Math.min(Math.max(Number(payload.expires_in ?? 3600), 60), 86_400);
  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token,
    expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
    scope: payload.scope ?? "",
    tokenType: payload.token_type ?? "Bearer",
  };
}

export async function readYoutubeChannel(accessToken: string): Promise<YoutubeChannelIdentity> {
  const url = new URL("https://www.googleapis.com/youtube/v3/channels");
  url.search = new URLSearchParams({ part: "id,snippet", mine: "true" }).toString();
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await safeJson<{
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        customUrl?: string;
        thumbnails?: { default?: { url?: string } };
      };
    }>;
  }>(response);
  const channel = payload.items?.[0];
  if (!response.ok || !channel?.id || !channel.snippet?.title) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_CHANNEL_NOT_FOUND",
      "The signed-in Google account does not expose a YouTube channel to TNGO.",
      409,
    );
  }
  return {
    id: channel.id,
    title: channel.snippet.title,
    handle: channel.snippet.customUrl ?? null,
    thumbnailUrl: safeHttpsUrl(channel.snippet.thumbnails?.default?.url),
  };
}

async function safeJson<T>(response: Response): Promise<T> {
  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > 256 * 1024) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_RESPONSE_INVALID",
      "YouTube returned an invalid account-linking response.",
    );
  }
  const text = await response.text();
  if (text.length > 256 * 1024) {
    throw new YoutubeIntegrationError(
      "YOUTUBE_RESPONSE_INVALID",
      "YouTube returned an invalid account-linking response.",
    );
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new YoutubeIntegrationError(
      "YOUTUBE_RESPONSE_INVALID",
      "YouTube returned an invalid account-linking response.",
    );
  }
}

function safeHttpsUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function base64UrlEncode(value: Uint8Array) {
  let binary = "";
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}
