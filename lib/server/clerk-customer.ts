import { logError } from "./log";
import { routeAccess } from "../domain/access";
import { sha256Hex } from "./crypto";
import { isJwtBearer } from "./request";
import { triggerConfiguration, verifyTriggerJwt } from "./trigger-customer";
import { readTriggerWebSession, type TriggerWebEnvironment } from "./trigger-web-auth";
import { withCustomerContext } from "./customer-context";

const CUSTOMER_ORIGINS = ["https://tngo.tv", "https://shop.tngo.tv"];

function isViewerPath(pathname: string) {
  return (
    [
      "/api/search",
      "/api/v1/catalog/home",
      "/api/v1/playback-sessions",
      "/api/v1/progress",
      "/api/v1/watch/progress",
    ].includes(pathname) ||
    /^\/api\/v1\/official-channel-media\/[^/]+\/(?:playback|shopping)$/.test(pathname) ||
    /^\/api\/v1\/watch\/[^/]+\/actions$/.test(pathname)
  );
}

/** Open to visitors, but the handler serves members in full and free viewers by the free rules. */
function isTieredPlayback(pathname: string) {
  return (
    /^\/api\/v1\/(?:official-channel-media|creator-films|business-films)\/[^/]+\/playback$/.test(
      pathname,
    ) || /^\/api\/mobile\/v1\/films\/[^/]+\/playback$/.test(pathname)
  );
}

/** API routes that only signed-in people may use need to know who is asking. */
function requiresCustomer(pathname: string, method: string) {
  if (typeof routeAccess !== "function") return false;
  const level = routeAccess(pathname, method);
  return level !== undefined && level !== "visitor" && level !== "machine";
}

export function isCustomerPath(pathname: string, method = "GET") {
  return (
    requiresCustomer(pathname, method) ||
    isTieredPlayback(pathname) ||
    (!pathname.startsWith("/api/") &&
      typeof routeAccess === "function" &&
      routeAccess(pathname) !== undefined) ||
    /^\/api\/billing\/(?:availability|bookings|instructor|advertising|advertising-studio|invoices|settlements|creator-settlements|enquiries)\/?$/.test(
      pathname,
    ) ||
    isViewerPath(pathname) ||
    /^\/tv(?:\/?|\.rsc)$/.test(pathname) ||
    /^\/social(?:\/|\.rsc$|$)/.test(pathname) ||
    /^\/brand-studio(?:\/?|\.rsc)$/.test(pathname) ||
    pathname === "/api/v1/device-authorizations/approve" ||
    /^\/(?:shop|api\/shop)(?:\/|\.rsc$|$)/.test(pathname) ||
    pathname === "/api/v1/newsletter-preferences" ||
    /^\/api\/v1\/official-channel-media\/[^/]+\/source$/.test(pathname) ||
    /^\/(?:sign-in|sign-up|invite|welcome|account|brands|creators|businesses|academy|studio|channel-studio|course-studio|channel-access)(?:\/|\.rsc$|$)/.test(
      pathname,
    ) ||
    /^\/api\/(?:invitations|funnel|academy|account|studio|brand-studio|academy-studio|social)(?:\/|$)/.test(
      pathname,
    )
  );
}

export async function handleCustomerAuthentication(
  request: Request,
  env: TriggerWebEnvironment & { DB?: D1Database },
  next: () => Promise<Response>,
): Promise<Response> {
  const anonymous = () =>
    withCustomerContext(
      {
        user: null,
        clerkSessionPresent: false,
        studioReturnTo: new URL(request.url).pathname,
        db: env.DB,
      },
      next,
    );
  const path = new URL(request.url).pathname;
  if (!isCustomerPath(path, request.method) || path.startsWith("/api/auth/")) return anonymous();
  if (!CUSTOMER_ORIGINS.includes(new URL(request.url).origin)) return anonymous();
  const config = typeof triggerConfiguration === "function" ? triggerConfiguration(env) : null;
  if (!config) return anonymous();
  // These handlers read an opaque TV device token or machine secret themselves. A signed-in app
  // sends a JWT to the same viewer routes, and that one is a customer.
  const reservedBearer =
    /^\/api\/social\/story-source\//.test(path) ||
    /^\/api\/v1\/official-channel-media\/[^/]+\/source$/.test(path) ||
    (isViewerPath(path) && !isJwtBearer(request));
  let sub: string | null = null;
  try {
    if (!reservedBearer && request.headers.has("authorization")) {
      const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
      const verified = token && (await verifyTriggerJwt(token, config));
      if (verified) sub = verified.user.accountUserId;
    } else {
      const session =
        typeof readTriggerWebSession === "function"
          ? await readTriggerWebSession(request, env)
          : null;
      sub = session?.sub ?? null;
    }
  } catch (error) {
    if (request.signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw error;
    }
    logError("public.trigger.authenticate", new Error("Authentication unavailable"), {
      request,
      status: 503,
    });
    return Response.json(
      { error: "AUTH_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
  if (!sub) return anonymous();
  let deleted = false;
  try {
    if (env.DB) {
      const deletedId = `deleted_${await sha256Hex(sub)}`;
      try {
        deleted = Boolean(
          await env.DB.prepare(
            "SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?) AND (last_stage IS NULL OR last_stage<>'intent_pending') LIMIT 1",
          )
            .bind(sub, deletedId)
            .first(),
        );
      } catch (lookupError) {
        if (/no such column:\s*last_stage/i.test(String(lookupError))) {
          deleted = Boolean(
            await env.DB.prepare(
              "SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?) LIMIT 1",
            )
              .bind(sub, deletedId)
              .first(),
          );
        } else {
          throw lookupError;
        }
      }
    }
  } catch (error) {
    if (request.signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw error;
    }
    logError("public.trigger.authenticate_db", new Error("Authentication store unavailable"), {
      request,
      status: 503,
    });
    return Response.json(
      { error: "AUTH_STORE_UNAVAILABLE" },
      { status: 503, headers: { "cache-control": "private, no-store" } },
    );
  }
  if (deleted) {
    if (path.startsWith("/api/"))
      return Response.json(
        { error: "ACCOUNT_DELETED" },
        { status: 403, headers: { "cache-control": "private, no-store" } },
      );
    return anonymous();
  }
  const result = await withCustomerContext(
    {
      user: {
        accountUserId: sub,
        email: "",
        fullName: null,
        displayName: "TNGO member",
        provider: "trigger",
      },
      clerkSessionPresent: false,
      canUseOwnerMembership: config.ownerSubjects.has(sub.slice(8)),
      db: env.DB,
      studioReturnTo: path,
    },
    next,
  );
  const response = new Response(result.body, result);
  response.headers.set("cache-control", "private, no-store");
  return response;
}
