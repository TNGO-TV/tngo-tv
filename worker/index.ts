import { publicCatalogURL } from "../lib/server/edge-cache";
import { logError } from "../lib/server/log";
import { appLinkResponse } from "../lib/domain/app-links";
import {
  embedClient,
  embedFollowUp,
  embedRequest,
  EMBED_REFUSAL_MESSAGE,
  type EmbedClient,
} from "../lib/server/embed-client";
import { PAYWALL_ENFORCED, routeAccess } from "../lib/domain/access";
import {
  type PageMeasure,
  anonymousPageRequest,
  cachedPublicPage,
  publicPageRevision,
  publicPageKey,
  isPublicPageRequest,
} from "./public-page-cache";
import { cachedPublicData, publicDataRequest } from "./public-data-cache";
import { cachedWatch } from "./watch-cache";
import { applySecurityHeaders } from "./security-headers";
import { issueCsrfToken } from "../lib/server/csrf";
import { stampEdgeSignals } from "../lib/server/edge-signals";
import { NOT_FOUND_PAGE, isDocumentRequest, withPageRecovery } from "./page-recovery";
declare const __TNGO_BRANDS_BUILD__: string;
/** How long each data centre trusts the publication revision before asking the remote D1 primary again.
 * Without a remote primary (local runs) there is no round trip to save, so every request reads it. */
const PUBLIC_REVISION_TTL_MS = 10_000;
import type { OwnerBackupEnv } from "./owner-backup";
import {
  enforceRouteAccess,
  handler,
  handleCustomerAuthentication,
  ownerBackup,
} from "./render-modules";
import { indexablePublicRequest } from "../lib/domain/public-indexing";

import type { CustomerEnvironment } from "../lib/server/customer-configuration";
import type { TriggerEnvironment } from "../lib/server/trigger-customer";
import type { ExecutiveVaultEnvironment } from "../lib/server/executive-contact-vault";

interface Env
  extends OwnerBackupEnv, CustomerEnvironment, TriggerEnvironment, ExecutiveVaultEnvironment {
  TNGO_PUBLIC_INDEXING_ENABLED?: string;
  TNGO_EMBED_CLIENTS?: string;
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET: R2Bucket;
  TNGO_BOOTSTRAP_OWNER_EMAIL?: string;
  TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_TEST_CHECKOUT_ENABLED?: string;
  TNGO_E2EE_ENABLED?: string;
  CHAT_LOG?: {
    getByName(name: string): { fetch(request: Request): Promise<Response> };
  };
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

// Image security config. SVG sources with .svg extension auto-skip the
// optimization endpoint on the client side (served directly, no proxy).
// To route SVGs through the optimizer (with security headers), set
// dangerouslyAllowSVG: true in next.config.js and uncomment below:
// const imageConfig: ImageConfig = { dangerouslyAllowSVG: true };

export function stripIdentityHeaders(request: Request) {
  const names = [...request.headers.keys()].filter((name) => name.startsWith("oai-authenticated-"));
  if (!names.length) return request;
  const clean = new Request(request);
  for (const name of names) clean.headers.delete(name);
  return clean;
}

function publicPageTiming() {
  const durations = { revision: 0, edge: 0, render: 0 };
  const measure: PageMeasure = async (stage, run) => {
    const start = performance.now();
    try {
      return await run();
    } finally {
      durations[stage] += performance.now() - start;
    }
  };
  return {
    measure,
    header: () =>
      Object.entries(durations)
        .map(([name, ms]) => name + ";dur=" + ms.toFixed(1))
        .join(", "),
  };
}

const PUBLIC_POLICY = "public, s-maxage=30, stale-while-revalidate=120";
// Keep only the publication version locally. Storing revision markers in caches.default
// would write even when a later render sets a session cookie or returns an error.
const mediaRevisions = new Map<string, { at: number; version: string }>();
async function mediaRevision(request: Request, db: D1Database, measure: PageMeasure) {
  const url = new URL(request.url);
  const key = url.origin + "/" + url.pathname.split("/")[1];
  const now = Date.now();
  const prior = mediaRevisions.get(key);
  const remember = url.origin === "https://tngo.tv" && typeof db?.withSession === "function";
  if (remember && prior && now >= prior.at && now - prior.at < PUBLIC_REVISION_TTL_MS)
    return prior.version;
  const version = await measure("revision", () => publicPageRevision(request, db));
  if (remember) mediaRevisions.set(key, { at: now, version });
  return version;
}
const CATALOG = "/api/v1/catalog/home";
function mediaURL(request: Request, url: URL) {
  if (!["GET", "HEAD"].includes(request.method) || url.protocol !== "https:") return null;
  const h = request.headers;
  if (h.has("host") && h.get("host") !== url.host) return null;
  if (h.has("accept-language") && !/^en(?:-US)?(?:,en;q=0\.9)?$/i.test(h.get("accept-language")!))
    return null;
  if (h.has("sec-ch-ua-mobile") && !/^\?[01]$/.test(h.get("sec-ch-ua-mobile")!)) return null;
  for (const name of h.keys()) {
    if (/^(?:cookie|authorization|proxy-authorization|origin|range|rsc|forwarded)$/.test(name))
      return null;
    if (/^(?:if-|cf-access-|oai-|next-|x-(?!forwarded-for$|forwarded-proto$|real-ip$))/.test(name))
      return null;
  }
  if (url.pathname === CATALOG) return publicCatalogURL(request);
  const accept = h.get("accept") ?? "*/*";
  if ((!accept.includes("text/html") && accept !== "*/*") || accept.includes("text/x-component"))
    return null;
  for (const key of url.searchParams.keys())
    if (!/^(utm_(source|medium|campaign|term|content)|gclid|fbclid)$/.test(key)) return null;
  return new URL(url.pathname, url.origin);
}
function storableMedia(response: Response, api: boolean) {
  const h = response.headers;
  const mime = h.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (
    response.status !== 200 ||
    mime !== (api ? "application/json" : "text/html") ||
    h.has("set-cookie") ||
    h.has("content-range") ||
    h.has("x-tngo-csrf-token") ||
    h.has("content-security-policy")
  )
    return false;
  if (
    [
      "cache-control",
      "cdn-cache-control",
      "cloudflare-cdn-cache-control",
      "surrogate-control",
    ].some((name) => /private|no-store|no-cache/i.test(h.get(name) ?? ""))
  )
    return false;
  return (h.get("vary") ?? "")
    .split(",")
    .every((value) => MEDIA_VARIANTS.has(value.trim().toLowerCase()));
}
const MEDIA_VARIANTS = new Set([
  "",
  "cookie",
  "authorization",
  "accept",
  "accept-encoding",
  "accept-language",
  "user-agent",
  "sec-ch-ua-mobile",
  "rsc",
  "next-url",
  "x-vinext-interception-context",
  "x-vinext-mounted-slots",
  "x-vinext-rsc-render-mode",
  "next-router-state-tree",
  "next-router-prefetch",
  "next-router-segment-prefetch",
]);
function varyMedia(headers: Headers, names: string[]) {
  const vary = new Set(
    (headers.get("vary") ?? "").split(",").map((value) => value.trim().toLowerCase()),
  );
  for (const name of names) if (!vary.has(name.toLowerCase())) headers.append("vary", name);
}
async function mediaResponse(
  request: Request,
  url: URL,
  cache: Cache,
  build: string,
  db: D1Database,
  render: (normalized?: URL) => Promise<Response>,
  waitUntil: (p: Promise<unknown>) => void,
  measure: PageMeasure,
) {
  const api = url.pathname === CATALOG;
  const normalized = mediaURL(request, url);
  const deliver = (response: Response, state?: "hit" | "miss") => {
    const headers = new Headers(response.headers);
    varyMedia(headers, ["Cookie", "Authorization", "Accept-Language"]);
    if (!api) varyMedia(headers, ["User-Agent", "Sec-CH-UA-Mobile"]);
    headers.set("cache-control", state ? PUBLIC_POLICY : "private, no-store");
    if (state) headers.set("x-tngo-edge", state);
    else headers.delete("x-tngo-edge");
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  };
  if (!normalized) return deliver(await measure("render", render));
  const clean = new Request(normalized, { headers: request.headers });
  let key: Request;
  try {
    const revision = await mediaRevision(clean, db, measure);
    key = new Request(publicPageKey(clean, build + "-public-v2", revision).url);
    const hit = await measure("edge", () => cache.match(key));
    if (hit && storableMedia(hit, api)) return deliver(hit, "hit");
  } catch {
    return deliver(await measure("render", render));
  }
  // The renderer must never reflect stripped tracking values into a shared copy.
  const result = await measure("render", () => render(normalized));
  if (!storableMedia(result, api)) return deliver(result);
  const response = deliver(result, "miss");
  if (request.method === "GET") {
    const copy = response.clone();
    waitUntil(cache.put(key, copy).catch(() => undefined));
  }
  return response;
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const original = request;
    request = stripIdentityHeaders(request);
    const url = new URL(request.url);
    const appLinks = appLinkResponse(request);
    if (appLinks) return appLinks;
    if (url.hostname === "shop.tngo.tv") {
      if (url.pathname === "/" || url.pathname === "") {
        url.pathname = "/shop";
        request = new Request(url.toString(), request);
      } else if (
        url.pathname === "/cart" ||
        url.pathname === "/checkout" ||
        url.pathname.startsWith("/checkout/") ||
        url.pathname === "/cms" ||
        url.pathname.startsWith("/cms/") ||
        url.pathname === "/collections" ||
        url.pathname.startsWith("/collections/") ||
        url.pathname === "/configurator" ||
        url.pathname.startsWith("/configurator/") ||
        url.pathname === "/dealers" ||
        url.pathname.startsWith("/dealers/") ||
        url.pathname === "/feed.xml" ||
        url.pathname === "/ffl-guide" ||
        url.pathname.startsWith("/ffl-guide/") ||
        url.pathname === "/orders" ||
        url.pathname.startsWith("/orders/")
      ) {
        url.pathname = "/shop" + url.pathname;
        request = new Request(url.toString(), request);
      }
    }
    let embedOrigin: string | undefined;
    let embedFor: EmbedClient | null = null;
    if (url.pathname.startsWith("/embed/")) {
      // The iframe document, or its player's own RSC request (/embed/<key>/<video>.rsc).
      const match = /^\/embed\/([\w-]+)\/([\w-]+?)(\.rsc)?\/?$/.exec(url.pathname);
      const client =
        match &&
        (match[3]
          ? embedFollowUp(env.TNGO_EMBED_CLIENTS, match[1], match[2], request)
          : embedClient(env.TNGO_EMBED_CLIENTS, match[1], request.headers));
      if (!client || request.method !== "GET") {
        // Only this inert refusal can be framed by an unapproved site.
        return new Response(
          `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="color-scheme" content="dark"><title>TNGO PLAYER</title><p role="status">${EMBED_REFUSAL_MESSAGE}</p></html>`,
          {
            status: 403,
            headers: {
              "content-type": "text/html; charset=utf-8",
              "content-security-policy": "default-src 'none'; sandbox",
              "cache-control": "private, no-store",
              "x-robots-tag": "noindex, nofollow, noarchive",
            },
          },
        );
      }
      embedOrigin = client.origin;
      embedFor = client;
    }

    const publicPage = isPublicPageRequest(request);
    // Anonymous cache candidates need the classification before lookup. All other requests
    // resolve it inside authentication, and the same decision governs the response cache policy.
    let required: ReturnType<typeof routeAccess> | null = null;
    const requiredLevel = () => {
      if (required === null) required = routeAccess(url.pathname, request.method);
      return required;
    };
    const anonymous = anonymousPageRequest(request);
    const privatePage = () => !anonymous || (PAYWALL_ENFORCED && requiredLevel() !== "visitor");
    const cache =
      typeof caches === "undefined"
        ? undefined
        : (caches as CacheStorage & { default?: Cache }).default;
    const build = typeof __TNGO_BRANDS_BUILD__ === "string" ? __TNGO_BRANDS_BUILD__ : "development";
    const cacheBuild = build + "-nonce-v1";
    const render = async (normalized?: URL) => {
      // Only the renderer receives this nonce. Replace client CSP and nonce headers before vinext reads them.
      const page = !url.pathname.startsWith("/api/") && !url.pathname.startsWith("/_");
      const nonce = page
        ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
        : "";
      // Cloudflare's country, network and bot signals travel to handlers as internal headers.
      const incoming = stampEdgeSignals(
        new Headers(request.headers),
        (request as Request & { cf?: Parameters<typeof stampEdgeSignals>[1] }).cf,
      );
      if (nonce) {
        incoming.set("content-security-policy", "script-src 'nonce-" + nonce + "'");
        incoming.delete("content-security-policy-report-only");
        incoming.set("x-tngo-render-nonce", nonce);
      }
      const renderRequest = normalized
        ? new Request(normalized, {
            method: request.method,
            headers: incoming,
            signal: request.signal,
          })
        : new Request(request, { headers: incoming });
      const response = await withPageRecovery(renderRequest, () =>
        handleCustomerAuthentication(renderRequest, env, async () => {
          // An address outside the route map (or the not-found page itself) gets the designed
          // not-found page with status 404; data, API and Flight requests keep the plain answer.
          const missing =
            isDocumentRequest(renderRequest) &&
            (requiredLevel() === undefined || url.pathname.replace(/\/$/, "") === NOT_FOUND_PAGE);
          if (PAYWALL_ENFORCED && !missing) {
            // Only the credential-free catalogue projection is public. Preserve the membership
            // gate on requests capable of reading viewer progress, including encoded aliases.
            const level = requiredLevel();
            const viewerCatalog =
              level === "visitor" &&
              (request.headers.has("cookie") || request.headers.has("authorization")) &&
              decodeURIComponent(url.pathname).replace(/\/$/, "") === CATALOG;
            const denied = await enforceRouteAccess(
              renderRequest,
              viewerCatalog ? "member_unverified" : level,
            );
            if (denied) return denied;
          }
          const backup = await ownerBackup(renderRequest, env);
          if (backup) return backup;

          if (url.pathname === "/_vinext/image") {
            const { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } =
              await import("vinext/server/image-optimization");
            const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
            return handleImageOptimization(
              renderRequest,
              {
                fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
                transformImage: async (body, { width, format, quality }) => {
                  const result = await env.IMAGES.input(body)
                    .transform(width > 0 ? { width } : {})
                    .output({ format, quality });
                  return result.response();
                },
              },
              allowedWidths,
            );
          }

          const designedNotFound = async () => {
            const page = await handler.fetch(
              new Request(new URL(NOT_FOUND_PAGE, url), renderRequest),
              env,
              ctx,
            );
            if (page.status !== 200) return page;
            return new Response(page.body, {
              status: 404,
              statusText: "Not Found",
              headers: page.headers,
            });
          };
          if (missing) return designedNotFound();
          const response = await handler.fetch(renderRequest, env, ctx);
          // notFound() inside a listed route (an unknown policy, article or film) answers the
          // framework's plain-text 404. A page gets the designed one; data requests keep the plain one.
          if (
            response.status === 404 &&
            isDocumentRequest(renderRequest) &&
            response.headers.get("content-type")?.startsWith("text/plain")
          ) {
            await response.body?.cancel();
            return designedNotFound();
          }
          return response;
        }),
      );
      const stamp =
        nonce &&
        !response.headers.has("content-security-policy") &&
        response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "text/html";
      if (!stamp && !response.headers.has("x-tngo-render-nonce")) return response;
      const headers = new Headers(response.headers);
      if (stamp) headers.set("x-tngo-render-nonce", nonce);
      else headers.delete("x-tngo-render-nonce");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    };
    const waitUntil = (promise: Promise<unknown>) => ctx.waitUntil(promise);
    // Filtered Watch queries retain their existing separate cache policy.
    const timing = publicPage ? publicPageTiming() : undefined;
    const media =
      url.pathname === "/" ||
      /^\/brands(?:\/[a-z0-9-]+)?$/.test(url.pathname) ||
      url.pathname === CATALOG;
    const response = embedOrigin
      ? await embedRequest.run({ client: embedFor! }, render)
      : media && cache && !privatePage()
        ? await mediaResponse(
            original,
            url,
            cache,
            cacheBuild,
            env.DB,
            render,
            waitUntil,
            timing?.measure ?? ((_stage, run) => run()),
          )
        : publicDataRequest(request) && (!PAYWALL_ENFORCED || requiredLevel() === "visitor")
          ? await cachedPublicData(request, cache, cacheBuild, render, waitUntil)
          : !publicPage || privatePage()
            ? timing
              ? await timing.measure("render", render)
              : await render()
            : cache && url.pathname === "/watch" && url.search
              ? await cachedWatch(request, env.DB, cache, render, cacheBuild, timing?.measure)
              : await cachedPublicPage(
                  request,
                  cache,
                  cacheBuild,
                  render,
                  waitUntil,
                  Date.now(),
                  env.DB,
                  typeof (env.DB as Partial<D1Database> | undefined)?.withSession === "function"
                    ? PUBLIC_REVISION_TTL_MS
                    : 0,
                  timing?.measure,
                );
    const headers = new Headers(response.headers);
    const contentType = headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (
      (publicPage || contentType === "text/html" || contentType === "text/x-component") &&
      privatePage()
    )
      headers.set("cache-control", "private, no-store");
    if (media) {
      varyMedia(headers, ["Cookie", "Authorization"]);
      if (!headers.has("x-tngo-edge") || !cache) headers.set("cache-control", "private, no-store");
    }
    if (timing) headers.set("server-timing", timing.header());
    if (!indexablePublicRequest(url.hostname, url.pathname, env.TNGO_PUBLIC_INDEXING_ENABLED))
      headers.set("x-robots-tag", "noindex, nofollow, noarchive, noimageindex");
    if (embedOrigin) headers.set("cache-control", "private, no-store");
    if (contentType === "text/html" && typeof issueCsrfToken === "function") {
      headers.set("x-tngo-csrf-token", await issueCsrfToken(env));
    }
    const personalize = applySecurityHeaders(headers, request, embedOrigin);
    const delivery = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
    const result = personalize ? personalize(delivery) : delivery;
    return media && result.ok && request.method === "HEAD" ? new Response(null, result) : result;
  },

  /** Scheduled cron handler: scheduled news publish, media recovery, account purge, and H5P draft cleanup. */
  async scheduled(event: { cron: string }, env: Env, ctx: ExecutionContext): Promise<void> {
    if (event.cron !== "*/15 * * * *") return;
    ctx.waitUntil(
      import("../lib/server/news-schedule")
        .then(({ publishScheduledNews }) => publishScheduledNews(env.DB))
        .catch((error) => logError("cron.publishScheduledNews", error)),
    );
    ctx.waitUntil(
      import("../lib/server/media-recovery")
        .then(({ recoverMediaJobs }) => recoverMediaJobs(env.DB, "cron:media-recovery"))
        .catch((error) => logError("cron.recoverMediaJobs", error)),
    );
    ctx.waitUntil(
      Promise.all([
        import("../lib/server/trigger-web-auth"),
        import("../lib/server/account-deletion"),
        import("../lib/server/account-redaction"),
      ])
        .then(
          ([
            { completeTriggerAccountErasure },
            { runAccountPurgeBatch },
            { createExternalErasureHooks },
          ]) => {
            const hooks = createExternalErasureHooks(
              env as unknown as {
                BUCKET?: Pick<R2Bucket, "delete">;
                TNGO_EXTERNAL_ERASURE_ADAPTER?: Fetcher;
              },
            );
            const issuerAdapter = env.TRIGGER_ACCOUNT_ADMIN
              ? async (id: string) => {
                  // Only a confirmed user intent claimed by this queue may touch the vault.
                  const now = new Date().toISOString();
                  const intent = await env.DB.prepare(
                    `SELECT requested_at FROM account_deletions d
                    WHERE account_user_id=? AND last_stage='intent_pending'
                      AND purged_at IS NULL AND clerk_deleted_at IS NULL
                      AND requested_at<=? AND lease_until>? AND lease_until<=?
                      AND (next_retry_at IS NULL OR next_retry_at<=?)
                      AND NOT EXISTS (SELECT 1 FROM account_erasure_acknowledgements a
                                      WHERE a.account_user_id=d.account_user_id)`,
                  )
                    .bind(id, now, now, new Date(Date.now() + 300000).toISOString(), now)
                    .first<{ requested_at: string }>();
                  if (
                    !/^trigger:[A-Za-z0-9_-]{1,64}$/.test(id) ||
                    !intent ||
                    new Date(intent.requested_at).toISOString() !== intent.requested_at
                  )
                    throw new Error("User deletion request not verified");
                  return completeTriggerAccountErasure(env, id);
                }
              : null;
            return runAccountPurgeBatch(env.DB, issuerAdapter, undefined, hooks);
          },
        )
        .catch(() => logError("cron.runAccountPurgeBatch", new Error("Identity purge pending"))),
    );
    ctx.waitUntil(
      import("../lib/server/academy-h5p-lifecycle")
        .then(({ collectH5pDrafts }) => collectH5pDrafts(env.DB, env.BUCKET))
        .catch((error) => logError("cron.collectH5pDrafts", error)),
    );
    ctx.waitUntil(
      import("../lib/server/academy-instructor-applications")
        .then(({ collectAbandonedApplicationUploads }) =>
          env.BUCKET && typeof env.DB?.prepare === "function"
            ? collectAbandonedApplicationUploads(env.DB, env.BUCKET)
            : 0,
        )
        .catch((error) => logError("cron.collectAbandonedApplicationUploads", error)),
    );
  },
};

export { EphemeralMessageRelay } from "../lib/server/social-messages";
export { ChatLog } from "../lib/server/chat-log";

export default worker;

export { TriggerAuthState } from "../lib/server/trigger-auth-state";
