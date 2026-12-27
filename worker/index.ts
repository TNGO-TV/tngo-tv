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

import type { ClerkEnvironment } from "../lib/server/clerk-configuration";
import type { TriggerEnvironment } from "../lib/server/trigger-customer";
import type { ExecutiveVaultEnvironment } from "../lib/server/executive-contact-vault";

interface Env
  extends OwnerBackupEnv, ClerkEnvironment, TriggerEnvironment, ExecutiveVaultEnvironment {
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

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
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
    const render = async () => {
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
      const renderRequest = new Request(request, { headers: incoming });
      const response = await withPageRecovery(renderRequest, () =>
        handleCustomerAuthentication(renderRequest, env, async () => {
          // An address outside the route map (or the not-found page itself) gets the designed
          // not-found page with status 404; data, API and Flight requests keep the plain answer.
          const missing =
            isDocumentRequest(renderRequest) &&
            (requiredLevel() === undefined || url.pathname.replace(/\/$/, "") === NOT_FOUND_PAGE);
          if (PAYWALL_ENFORCED && !missing) {
            const denied = await enforceRouteAccess(renderRequest, requiredLevel());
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
    const response = embedOrigin
      ? await embedRequest.run({ client: embedFor! }, render)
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
    return personalize ? personalize(delivery) : delivery;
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
              ? (id: string) => completeTriggerAccountErasure(env, id)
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
