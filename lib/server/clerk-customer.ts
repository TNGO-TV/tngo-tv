import {sha256Hex} from './crypto';
import { createClerkClient, type User } from "@clerk/backend";
import type { CustomerUser } from "../auth/customer";
import { clerkConfiguration, type ClerkEnvironment } from "./clerk-configuration";
import { withCustomerContext } from "./customer-context";

const CUSTOMER_ORIGINS = ["https://tngo.tv", "https://tngotv.com", "https://tngo-tv.zenas-capetown.chatgpt.site"];
/** Isolated test Worker. Admitted only with Clerk test keys and TNGO_ENVIRONMENT=test. */
/** The isolated test site: tngotv.com (owner decision, 9 Oct 2026) and its workers.dev address. */
export const TEST_CUSTOMER_ORIGIN = "https://tngotv.com";
export const TEST_SITE_ORIGINS: readonly string[] = Object.freeze([TEST_CUSTOMER_ORIGIN, "https://tngo-tv-test.zenas-capetown.workers.dev"]);
export const isTestSiteOrigin = (origin: string) => TEST_SITE_ORIGINS.includes(origin);

function isViewerPath(pathname: string) {
  return ["/api/v1/catalog/home", "/api/v1/playback-sessions", "/api/v1/progress"].includes(pathname)
    || /^\/api\/v1\/watch\/[^/]+\/actions$/.test(pathname);
}

export function isCustomerPath(pathname: string) {
  return isViewerPath(pathname) || pathname === "/api/v1/device-authorizations/approve"
    || pathname === "/api/v1/newsletter-preferences"
    || /^\/api\/v1\/official-channel-media\/[^/]+\/source$/.test(pathname)
    || /^\/(?:sign-in|sign-up|invite|account|academy|studio|brand-studio|channel-studio|course-studio|brand-access|channel-access)(?:\/|\.rsc$|$)/.test(pathname)
    || /^\/api\/(?:invitations|feedback|funnel|academy|account|studio|brand-studio|academy-studio|social)(?:\/|$)/.test(pathname);
}

export function customerFromClerkUser(user: Pick<User, "id" | "banned" | "locked" | "primaryEmailAddressId" | "emailAddresses" | "firstName" | "lastName">): CustomerUser | null {
  if (!/^user_[A-Za-z0-9]+$/.test(user.id) || user.id.length > 180 || user.banned || user.locked) return null;
  const primary = user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId);
  if (!primary || primary.verification?.status !== "verified") return null;
  const email = primary.emailAddress.trim().toLowerCase();
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+$/.test(email)) return null;
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || null;
  return { accountUserId: `clerk:${user.id}`, email, fullName, displayName: fullName ?? email, provider: "clerk" };
}

/** Workers exposes getAll("Set-Cookie"); Node exposes getSetCookie(). */
export function clerkResponseCookies(headers: Headers): string[] {
  const compatible = headers as Headers & { getSetCookie?: () => string[]; getAll?: (name: string) => string[] };
  if (typeof compatible.getSetCookie === "function") return compatible.getSetCookie();
  if (typeof compatible.getAll === "function") return compatible.getAll("Set-Cookie");
  if (!headers.has("set-cookie")) return [];
  throw new Error("Unsupported response cookie API");
}

/** Called once at the Worker boundary. No customer-controlled identity headers. */
export async function handleCustomerAuthentication(
  request: Request,
  env: ClerkEnvironment,
  next: () => Promise<Response>,
  authenticateAll = false,
): Promise<Response> {
  const url = new URL(request.url);
  if (!authenticateAll && !isCustomerPath(url.pathname)) return next();
  const config = clerkConfiguration(env);
  if (env.TNGO_CLERK_ENABLED === "true" && !config.configured) {
    return Response.json(
      { error: "ACCOUNT_TEMPORARILY_UNAVAILABLE", message: "Account services are temporarily unavailable. Please try again." },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
  if (!config.enabled) return next();
  const localDevelopment = config.publishableKey.startsWith("pk_test_")
    && ["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol === "http:";
  const isolatedTestSite = env.TNGO_ENVIRONMENT === "test" && config.publishableKey.startsWith("pk_test_")
    && config.secretKey.startsWith("sk_test_") && isTestSiteOrigin(url.origin);
  if (!CUSTOMER_ORIGINS.includes(url.origin) && !localDevelopment && !isolatedTestSite) {
    return Response.json({ error: "ACCOUNT_ORIGIN_FORBIDDEN" }, { status: 403 });
  }
  const cookie = request.headers.get("cookie") ?? "";
  const clerkCookiePresent = /(?:^|;\s*)__session(?:_[^=;]+)?=/.test(cookie);
  const viewerPath = isViewerPath(url.pathname);
  // These existing TV APIs reserve Authorization for opaque device tokens.
  // Browser identity comes from Clerk cookies; device validation stays in D1.
  if (viewerPath && !clerkCookiePresent) {
    const response = await withCustomerContext({ user: null, clerkSessionPresent: false }, next);
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  const clerkSessionPresent = clerkCookiePresent
    || Boolean(request.headers.get("authorization"));
  try {
    const client = createClerkClient({ publishableKey: config.publishableKey, secretKey: config.secretKey });
    let authenticationRequest = request;
    if (viewerPath && request.headers.has("authorization")) {
      const headers = new Headers(request.headers);
      headers.delete("authorization");
      authenticationRequest = new Request(request.url, { method: request.method, headers });
    }
    const state = await client.authenticateRequest(authenticationRequest, {
      authorizedParties: localDevelopment || isolatedTestSite ? [url.origin] : CUSTOMER_ORIGINS,
      acceptsToken: "session_token",
    });
    if (state.status === "handshake") {
      // Browser navigation can refresh its session. APIs must not redirect a POST.
      if (request.method === "GET" && !url.pathname.startsWith("/api/") && state.headers.has("location")) {
        const headers = new Headers(state.headers);
        headers.set("cache-control", "private, no-store");
        return new Response(null, { status: 307, headers });
      }
      return Response.json({ error: "ACCOUNT_SESSION_REFRESH_REQUIRED", message: "Please sign in again." }, { status: 401, headers: { "cache-control": "no-store" } });
    }
    const auth = state.toAuth();
    let user: CustomerUser | null = null;
    if (state.isAuthenticated && auth?.userId && auth.sessionStatus !== "pending"
      && auth.sessionClaims.iss === config.issuer
      && (localDevelopment || isolatedTestSite ? [url.origin] : CUSTOMER_ORIGINS).includes(auth.sessionClaims.azp ?? "")) {
      try {
        const profile = await client.users.getUser(auth.userId);
        if (profile.id === auth.userId) user = customerFromClerkUser(profile);
      } catch(error) {
        // A deleted user is signed out; provider outages still fail closed below.
        if(!error || typeof error!=='object' || !('status' in error) || error.status!==404)throw error;
      }
    }
    if(user&&(env as ClerkEnvironment & {DB?:D1Database}).DB){const deletion=await (env as ClerkEnvironment & {DB:D1Database}).DB.prepare('SELECT 1 FROM account_deletions WHERE account_user_id IN (?,?)').bind(user.accountUserId,`deleted_${await sha256Hex(user.accountUserId)}`).first();if(deletion&&!['/api/account/delete','/api/beta/access'].includes(url.pathname))return Response.json({error:'ACCOUNT_DELETED',message:'This account has been deleted.'},{status:403,headers:{'cache-control':'private, no-store'}});}
    const canUseOwnerMembership = Boolean(user && /^user_[A-Za-z0-9]+$/.test(env.TNGO_CLERK_OWNER_USER_ID ?? "")
      && user.accountUserId === `clerk:${env.TNGO_CLERK_OWNER_USER_ID}`);
    const response = await withCustomerContext({ user, clerkSessionPresent, canUseOwnerMembership }, next);
    const headers = new Headers(response.headers);
    // Preserve SDK session-refresh cookies; never cache personalised responses.
    for (const value of clerkResponseCookies(state.headers)) headers.append("set-cookie", value);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch {
    // SDK messages can contain request details. Fail closed without logging them.
    return Response.json({ error: "ACCOUNT_TEMPORARILY_UNAVAILABLE", message: "Account services are temporarily unavailable. Please try again." }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
