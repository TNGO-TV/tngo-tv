import { getCustomerContext } from "./customer-context";
import { getD1 } from "../../db";
import { sha256Hex } from "./crypto";

export function actorEmail() {
  return getCustomerContext()?.user?.email ?? "";
}

export function actorUserId() {
  return getCustomerContext()?.user?.accountUserId ?? "";
}

/** Customer access tokens are JWTs. TV device tokens and machine secrets are opaque strings. */
export function isJwtBearer(request: Request) {
  return /^Bearer\s+[\w-]+\.[\w-]+\.[\w-]+$/i.test(
    request.headers.get("authorization")?.trim() ?? "",
  );
}

export type ViewerPrincipal = {
  accountUserId: string;
  authType: "browser" | "device";
  deviceId: string | null;
  scopes: readonly ["catalogue:read", "playback:create", "progress:read", "progress:write"];
};

export async function resolveViewer(request: Request): Promise<ViewerPrincipal | null> {
  const browserAccountId = actorUserId();
  const authorization = request.headers.get("authorization");

  if (authorization && !/^Bearer\s+\S+$/i.test(authorization.trim())) return null;
  const bearer = authorization?.trim().replace(/^Bearer\s+/i, "") ?? "";

  // An app's JWT was already verified with the request; only opaque device tokens are looked up.
  if (!bearer || isJwtBearer(request)) {
    return browserAccountId
      ? {
          accountUserId: browserAccountId,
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
    .prepare(
      `
      SELECT id, account_user_id AS accountUserId
      FROM devices
      WHERE token_hash = ? AND status = 'active' AND token_expires_at > ?
      LIMIT 1
    `,
    )
    .bind(tokenHash, now)
    .first<{ id: string; accountUserId: string | null }>();

  if (!device?.accountUserId) return null;
  if (browserAccountId && browserAccountId !== device.accountUserId) return null;

  const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  await getD1()
    .prepare(
      `
      UPDATE devices SET last_seen_at = ?, updated_at = ?
      WHERE id = ? AND (last_seen_at IS NULL OR last_seen_at < ?)
    `,
    )
    .bind(now, now, device.id, staleBefore)
    .run();

  return {
    accountUserId: device.accountUserId,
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
        {
          error: "VIEWER_AUTHENTICATION_REQUIRED",
          message: "A valid viewer or device session is required.",
        },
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

export function actorIdentifier() {
  return actorEmail().trim().toLowerCase() || actorUserId();
}

export function requireActor() {
  const userId = actorUserId();
  if (!userId) {
    return {
      actor: null,
      response: Response.json(
        { error: "AUTHENTICATION_REQUIRED", message: "A signed-in owner is required." },
        { status: 401 },
      ),
    } as const;
  }

  return { actor: actorEmail().trim().toLowerCase() || userId, response: null } as const;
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

/** Everything the phone app writes besides chat and account deletion, which check for themselves.
 * tests/app-member-actions.test.mjs sends each one the way the app does. */
const APP_WRITES = [
  /^POST \/api\/mobile\/v1\/alerts$/,
  /^POST \/api\/social\/(?:me|flares|images|reports|comments|notifications|stories)$/,
  /^POST \/api\/social\/profiles\/[\w:-]+\/(?:follow|block)$/,
  /^POST \/api\/social\/flares\/[\w:-]+\/reaction$/,
  /^POST \/api\/social\/comments\/[\w:-]+\/(?:delete|reaction)$/,
  /^POST \/api\/social\/stories\/[\w:-]+\/(?:play|status|publish)$/,
  /^POST \/api\/v1\/live-shopping\/shows\/[\w-]+\/messages(?:\/[\w-]+\/report)?$/,
  /^PUT \/api\/v1\/watch\/[\w:-]+\/actions$/,
  /^POST \/api\/academy\/learner\/courses\/[^/]+\/progress$/,
  /^POST \/api\/academy\/learner\/courses\/[^/]+\/lessons\/[^/]+\/(?:content|notes|forum)$/,
];
/** Preview lessons are open to people without an account. */
const APP_PREVIEW_WRITE = /^POST \/api\/academy\/courses\/[^/]+\/preview\/[^/]+\/(?:content|view)$/;

/** The app sends no Origin. Its requests carry nothing a browser adds by itself, so another website
 * can't cause one: the member is known only from the app's own token, verified before this. */
function appWrite(request: Request) {
  if (
    ["cookie", "origin", "referer", "sec-fetch-site", "sec-fetch-mode", "sec-fetch-dest"].some(
      (header) => request.headers.has(header),
    )
  )
    return false;
  const write = `${request.method} ${new URL(request.url).pathname}`;
  if (isJwtBearer(request) && actorUserId())
    return APP_PREVIEW_WRITE.test(write) || APP_WRITES.some((allowed) => allowed.test(write));
  return !request.headers.has("authorization") && APP_PREVIEW_WRITE.test(write);
}

export function requireSameOrigin(request: Request) {
  if (appWrite(request)) return null;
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
