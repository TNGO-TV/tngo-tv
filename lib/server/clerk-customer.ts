import { logError } from "./log";
import { sha256Hex } from "./crypto";
import { createClerkClient, type User } from "@clerk/backend";
import type { CustomerUser } from "../auth/customer";
import { clerkConfiguration, type ClerkEnvironment } from "./clerk-configuration";
import {
  triggerConfiguration,
  verifyTriggerJwt,
  type TriggerEnvironment,
} from "./trigger-customer";
import { isPublicPageRequest } from "../../worker/public-page-cache";
import { withCustomerContext } from "./customer-context";

const CUSTOMER_ORIGINS = ["https://tngo.tv", "https://shop.tngo.tv"];

// Entries never outlive the lookup's original 60-second window.
const PROFILE_TTL_MS = 60_000;
const MAX_CACHED_PROFILES = 1024;
const profileCache = new Map<string, { user: CustomerUser; expiresAt: number }>();

function isViewerPath(pathname: string) {
  return (
    ["/api/v1/catalog/home", "/api/v1/playback-sessions", "/api/v1/progress"].includes(pathname) ||
    /^\/api\/v1\/watch\/[^/]+\/actions$/.test(pathname)
  );
}

export function isCustomerPath(pathname: string) {
  return (
    /^\/api\/billing\/(?:availability|bookings|instructor|advertising|advertising-studio|invoices|settlements|creator-settlements|enquiries)\/?$/.test(
      pathname,
    ) ||
    isViewerPath(pathname) ||
    /^\/brand-studio(?:\/?|\.rsc)$/.test(pathname) ||
    pathname === "/api/v1/device-authorizations/approve" ||
    /^\/(?:shop|api\/shop)(?:\/|\.rsc$|$)/.test(pathname) ||
    pathname === "/api/v1/newsletter-preferences" ||
    /^\/api\/v1\/official-channel-media\/[^/]+\/source$/.test(pathname) ||
    /^\/(?:sign-in|sign-up|invite|account|academy|studio|channel-studio|course-studio|channel-access)(?:\/|\.rsc$|$)/.test(
      pathname,
    ) ||
    /^\/api\/(?:invitations|funnel|academy|account|studio|brand-studio|academy-studio|social)(?:\/|$)/.test(
      pathname,
    )
  );
}

export function configuredOwnerSubjects(setting: string | undefined) {
  return new Set(
    (setting ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter((id) => /^user_[A-Za-z0-9]+$/.test(id)),
  );
}

export function customerFromClerkUser(
  user: Pick<
    User,
    | "id"
    | "banned"
    | "locked"
    | "primaryEmailAddressId"
    | "emailAddresses"
    | "firstName"
    | "lastName"
  >,
): CustomerUser | null {
  if (!/^user_[A-Za-z0-9]+$/.test(user.id) || user.id.length > 180 || user.banned || user.locked)
    return null;
  const primary = user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId);
  if (!primary || primary.verification?.status !== "verified") return null;
  const email = primary.emailAddress.trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+$/.test(email)) return null;
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || null;
  return {
    accountUserId: `clerk:${user.id}`,
    email,
    fullName,
    displayName: fullName ?? email,
    provider: "clerk",
  };
}

async function verifiedSessionProfile(
  client: ReturnType<typeof createClerkClient>,
  issuer: string,
  userId: string,
  sessionId: string | null | undefined,
): Promise<CustomerUser | null> {
  const startedAt = Date.now();
  const key = sessionId && JSON.stringify([issuer, userId, sessionId]);
  const cached = key ? profileCache.get(key) : undefined;
  if (cached && startedAt < cached.expiresAt) return { ...cached.user };
  if (key) profileCache.delete(key);

  const profile = await client.users.getUser(userId);
  const expiresAt = startedAt + PROFILE_TTL_MS;
  if (profile.id !== userId || Date.now() >= expiresAt) return null;
  const user = customerFromClerkUser(profile);
  if (key && user) {
    if (profileCache.size >= MAX_CACHED_PROFILES) {
      const oldest = profileCache.keys().next().value;
      if (oldest) profileCache.delete(oldest);
    }
    profileCache.set(key, { user: { ...user }, expiresAt });
  }
  return user;
}

/** Workers exposes getAll("Set-Cookie"); Node exposes getSetCookie(). */
export function clerkResponseCookies(headers: Headers): string[] {
  const compatible = headers as Headers & {
    getSetCookie?: () => string[];
    getAll?: (name: string) => string[];
  };
  if (typeof compatible.getSetCookie === "function") return compatible.getSetCookie();
  if (typeof compatible.getAll === "function") return compatible.getAll("Set-Cookie");
  if (!headers.has("set-cookie")) return [];
  throw new Error("Unsupported response cookie API");
}

/** Called once at the Worker boundary. No customer-controlled identity headers. */
export async function handleCustomerAuthentication(
  request: Request,
  env: ClerkEnvironment & TriggerEnvironment & { DB?: D1Database },
  next: () => Promise<Response>,
): Promise<Response> {
  const url = new URL(request.url);
  const config = clerkConfiguration(env);
  const triggerConfig =
    typeof triggerConfiguration === "function" ? triggerConfiguration(env) : null;
  const loopback = url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
  const path = url.pathname.replace(/\.rsc\/?$/, "");
  let studioReturnTo: string | undefined;
  if (path === "/studio" || path.startsWith("/studio/")) {
    const search = new URLSearchParams(url.search);
    search.delete("_rsc");
    search.delete("__clerk_handshake");
    search.delete("__clerk_handshake_nonce");
    studioReturnTo = path + (search.size ? "?" + search.toString() : "");
  }
  const anonymous = () =>
    withCustomerContext({ user: null, clerkSessionPresent: false, studioReturnTo }, next);
  if (!config.enabled && !triggerConfig) {
    if (!loopback && !isPublicPageRequest(request)) {
      return Response.json(
        {
          error: "ACCOUNT_TEMPORARILY_UNAVAILABLE",
          message: "Account services are temporarily unavailable. Please try again.",
        },
        { status: 503, headers: { "cache-control": "no-store" } },
      );
    }
    return anonymous();
  }
  const localDevelopment =
    loopback && (config.publishableKey.startsWith("pk_test_") || Boolean(triggerConfig));
  if (!CUSTOMER_ORIGINS.includes(url.origin) && !localDevelopment) {
    return Response.json({ error: "ACCOUNT_ORIGIN_FORBIDDEN" }, { status: 403 });
  }
  const cookie = request.headers.get("cookie") ?? "";
  const clerkCookiePresent = /(?:^|;\s*)__session(?:_[^=;]+)?=[^;\s]+/.test(cookie);
  // These handlers verify their own opaque bearer credentials. Only their browser
  // cookie, if present, belongs to Clerk.
  const bearerPath = url.pathname.replace(/\/+$/, "");
  const reservedBearer =
    isViewerPath(bearerPath) ||
    /^\/api\/internal\/media-recovery(?:\/|$)/.test(bearerPath) ||
    ["/api/v1/watch/progress", "/api/search"].includes(bearerPath);
  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  const bearerMatch = !reservedBearer ? /^Bearer\s+(\S+)$/i.exec(authHeader) : null;

  // Prefer Tervory Trigger Customer Sign-In OIDC Bearer verification when configured.
  if (
    triggerConfig &&
    bearerMatch &&
    !clerkCookiePresent &&
    typeof verifyTriggerJwt === "function"
  ) {
    const verifiedTrigger = await verifyTriggerJwt(bearerMatch[1], triggerConfig);
    if (verifiedTrigger) {
      const response = await withCustomerContext(
        {
          user: verifiedTrigger.user,
          clerkSessionPresent: false,
          canUseOwnerMembership: verifiedTrigger.isOwner,
          studioReturnTo,
          db: env.DB,
        },
        next,
      );
      const headers = new Headers(response.headers);
      headers.set("cache-control", "private, no-store");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
    // When Clerk is removed/disabled, an invalid Trigger Bearer fails closed anonymously.
    if (!config.enabled) {
      const response = await anonymous();
      const headers = new Headers(response.headers);
      headers.set("cache-control", "private, no-store");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }
  }

  if (!config.enabled) {
    const response = await anonymous();
    if (!isCustomerPath(url.pathname) && !reservedBearer) return response;
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const clerkSessionPresent = clerkCookiePresent || Boolean(bearerMatch);
  // A section's first document request can precede its session cookie. Clerk
  // uses the active-client cookie to start a handshake, then verifies the callback.
  const sessionRecovery =
    request.method === "GET" &&
    isCustomerPath(path) &&
    !path.startsWith("/api/") &&
    !url.pathname.endsWith(".rsc") &&
    !request.headers.has("rsc") &&
    (/(?:^|;\s*)__client_uat(?:_[^=;]+)?=[1-9]\d*(?:;|$)/.test(cookie) ||
      /(?:^|;\s*)__clerk_handshake(?:_nonce)?=[^;\s]+/.test(cookie) ||
      url.searchParams.has("__clerk_handshake_nonce") ||
      url.searchParams.has("__clerk_handshake"));
  if (!clerkSessionPresent && !sessionRecovery) {
    const response = await anonymous();
    // The path list preserves cache policy only. Every handler has already run in context.
    if (!isCustomerPath(url.pathname) && !reservedBearer) return response;
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  try {
    const client = createClerkClient({
      publishableKey: config.publishableKey,
      secretKey: config.secretKey,
    });
    let authenticationRequest = request;
    if (reservedBearer && request.headers.has("authorization")) {
      const headers = new Headers(request.headers);
      headers.delete("authorization");
      authenticationRequest = new Request(request.url, { method: request.method, headers });
    }
    // One host: sessions are accepted only when they were issued for this origin.
    const authorizedParties = [url.origin];
    const state = await client.authenticateRequest(authenticationRequest, {
      authorizedParties,
      acceptsToken: "session_token",
    });
    if (state.status === "handshake") {
      // Browser navigation can refresh its session. APIs must not redirect a POST.
      if (
        request.method === "GET" &&
        !url.pathname.startsWith("/api/") &&
        state.headers.has("location")
      ) {
        const headers = new Headers(state.headers);
        headers.set("cache-control", "private, no-store");
        return new Response(null, { status: 307, headers });
      }
      return Response.json(
        { error: "ACCOUNT_SESSION_REFRESH_REQUIRED", message: "Please sign in again." },
        { status: 401, headers: { "cache-control": "no-store" } },
      );
    }
    const auth = state.toAuth();
    let user: CustomerUser | null = null;
    if (
      state.isAuthenticated &&
      auth?.userId &&
      auth.sessionStatus !== "pending" &&
      auth.sessionClaims.iss === config.issuer &&
      authorizedParties.includes(auth.sessionClaims.azp ?? "")
    ) {
      try {
        user = await verifiedSessionProfile(client, config.issuer, auth.userId, auth.sessionId);
      } catch (error) {
        // A deleted user is signed out; provider outages still fail closed below.
        if (!error || typeof error !== "object" || !("status" in error) || error.status !== 404)
          throw error;
      }
    }
    if (user && env.DB) {
      const deletion = await env.DB.prepare(
        "SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?)",
      )
        .bind(user.accountUserId, `deleted_${await sha256Hex(user.accountUserId)}`)
        .first();
      if (deletion && !["/api/account/delete"].includes(url.pathname))
        return Response.json(
          { error: "ACCOUNT_DELETED", message: "This account has been deleted." },
          { status: 403, headers: { "cache-control": "private, no-store" } },
        );
    }
    const canUseOwnerMembership = Boolean(
      user && configuredOwnerSubjects(env.TNGO_CLERK_OWNER_USER_ID).has(auth?.userId ?? ""),
    );
    const response = await withCustomerContext(
      { user, clerkSessionPresent, canUseOwnerMembership, db: env.DB, studioReturnTo },
      next,
    );
    const headers = new Headers(response.headers);
    // Preserve SDK session-refresh cookies; never cache personalised responses.
    for (const value of clerkResponseCookies(state.headers)) headers.append("set-cookie", value);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    const providerStatus = Number((error as { status?: number } | null)?.status);
    if (
      !(providerStatus >= 400 && providerStatus < 500) &&
      !request?.signal?.aborted &&
      (error as { name?: string } | null)?.name !== "AbortError"
    )
      logError("public.clerk.authenticate", error, { request, status: 503 });
    return Response.json(
      {
        error: "ACCOUNT_TEMPORARILY_UNAVAILABLE",
        message: "Account services are temporarily unavailable. Please try again.",
      },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
