import { getCustomerContext, isHttpLoopback } from "./customer-context";
import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";

function loopbackHeader(request: Request, name: string) {
  const value = request.headers.get(name);
  return value && isHttpLoopback(request) ? value.trim() : "";
}

export function actorEmail(request: Request) {
  const context = getCustomerContext();
  if (context) return context.user?.email ?? "";
  return loopbackHeader(request, "oai-authenticated-user-email").toLowerCase();
}

export function actorUserId(request: Request) {
  const context = getCustomerContext();
  if (context) return context.user?.accountUserId ?? "";
  const value = loopbackHeader(request, "oai-authenticated-user-id");
  return value.length > 0 && value.length <= 200 ? value : "";
}

export type ViewerPrincipal = {
  userEmail: string;
  authType: "browser" | "device";
  deviceId: string | null;
  scopes: readonly ["catalogue:read", "playback:create", "progress:read", "progress:write"];
};

export async function resolveViewer(request: Request): Promise<ViewerPrincipal | null> {
  const browserEmail = actorEmail(request);
  const authorization = request.headers.get("authorization");

  if (authorization && !/^Bearer\s+\S+$/i.test(authorization.trim())) return null;
  const bearer = authorization?.trim().replace(/^Bearer\s+/i, "") ?? "";

  if (!bearer) {
    return browserEmail
      ? {
          userEmail: browserEmail,
          authType: "browser",
          deviceId: null,
          scopes: ["catalogue:read", "playback:create", "progress:read", "progress:write"],
        }
      : null;
  }
  if (bearer.length < 32 || bearer.length > 256) return null;

  const tokenHash = await sha256Hex(bearer);
  const now = new Date().toISOString();
  const device = await getD1()
    .prepare(`
      SELECT id, user_email AS userEmail
      FROM devices
      WHERE token_hash = ? AND status = 'active' AND token_expires_at > ?
      LIMIT 1
    `)
    .bind(tokenHash, now)
    .first<{ id: string; userEmail: string }>();

  if (!device) return null;
  const normalizedDeviceEmail = device.userEmail.trim().toLowerCase();
  if (browserEmail && browserEmail !== normalizedDeviceEmail) return null;

  const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await getD1()
    .prepare(`
      UPDATE devices SET last_seen_at = ?, updated_at = ?
      WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < ?)
    `)
    .bind(now, now, device.id, staleBefore)
    .run();

  return {
    userEmail: normalizedDeviceEmail,
    authType: "device",
    deviceId: device.id,
    scopes: ["catalogue:read", "playback:create", "progress:read", "progress:write"],
  };
}

export async function requireViewer(request: Request) {
  const principal = await resolveViewer(request);
  if (!principal) {
    return {
      principal: null,
      response: Response.json(
        { error: "VIEWER_AUTHENTICATION_REQUIRED", message: "A valid viewer or device session is required." },
        { status: 401, headers: { "cache-control": "no-store" } },
      ),
    } as const;
  }

  if (principal.authType === "browser" && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const response = requireSameOrigin(request);
    if (response) return { principal: null, response } as const;
  }

  return { principal, response: null } as const;
}

export function requireActor(request: Request) {
  const actor = actorEmail(request);
  if (!actor) {
    return {
      actor: null,
      response: Response.json(
        { error: "AUTHENTICATION_REQUIRED", message: "A signed-in owner is required." },
        { status: 401 },
      ),
    } as const;
  }

  return { actor, response: null } as const;
}

export function requestId(request: Request) {
  return request.headers.get("x-request-id") ?? crypto.randomUUID();
}

export function apiError(code: string, message: string, status = 400) {
  return Response.json(
    { error: code, message },
    { status, headers: { "cache-control": "no-store" } },
  );
}

export function requireSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const requestOrigin = new URL(request.url).origin;
  if (origin) {
    return origin === requestOrigin
      ? null
      : apiError("ORIGIN_FORBIDDEN", "The request origin is not allowed.", 403);
  }
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  const referer = request.headers.get("referer");
  const refererMatches = !referer || safeOrigin(referer) === requestOrigin;
  return fetchSite === "same-origin" && refererMatches
    ? null
    : apiError("ORIGIN_FORBIDDEN", "The request origin is not allowed.", 403);
}

function safeOrigin(value: string) {
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}
