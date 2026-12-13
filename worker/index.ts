import { logError } from "../lib/server/log";
import { embedClient, embedRequest, EMBED_REFUSAL_MESSAGE } from "../lib/server/embed-client";
import { PAYWALL_ENFORCED, routeAccess } from "../lib/domain/access";
import {
  type PageMeasure,
  anonymousPageRequest,
  cachedPublicPage,
  isPublicPageRequest,
} from "./public-page-cache";
import { cachedWatch } from "./watch-cache";
import { applySecurityHeaders } from "./security-headers";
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
import { triggersNewsSync } from "../lib/server/news-sync";
import { isIndexableNewsPath } from "../lib/domain/news";

import type { ClerkEnvironment } from "../lib/server/clerk-configuration";

interface Env extends OwnerBackupEnv, ClerkEnvironment {
  TNGO_EMBED_CLIENTS?: string;
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET: R2Bucket;
  TNGO_BOOTSTRAP_OWNER_EMAIL?: string;
  TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_TEST_CHECKOUT_ENABLED?: string;
  NOTION_TOKEN?: string;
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

/** Imports approved TNGO News from Notion in the background, at most once per interval. */
async function syncNews(env: Env, minIntervalSeconds: number) {
  if (!env.NOTION_TOKEN) return;
  const [{ syncNewsFromNotion }, { prepareNewsPhoto, backfillNewsPhoto }] = await Promise.all([
    import("../lib/server/news-sync"),
    import("../lib/server/news-photo"),
  ]);
  return syncNewsFromNotion({
    db: env.DB,
    token: env.NOTION_TOKEN,
    minIntervalSeconds,
    mode: "live",
    preparePhoto: (slug, bytes, focal) => prepareNewsPhoto(env, slug, bytes, focal),
    storeImage: async (key, bytes, contentType) => {
      await env.BUCKET.put(key, bytes, { httpMetadata: { contentType } });
    },
  }).then(async (result) => {
    if (result.ran) await backfillNewsPhoto(env);
  });
}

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
    if (url.pathname.startsWith("/embed/")) {
      const match = /^\/embed\/([\w-]+)\/([\w-]+)\/?$/.exec(url.pathname);
      const client = match && embedClient(env.TNGO_EMBED_CLIENTS, match[1], request.headers);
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
    // Preserve the news scheduling source contract.
    // prettier-ignore
    if (request.method === "GET" && triggersNewsSync(url.pathname)) ctx.waitUntil(syncNews(env, 15 * 60));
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
      ? await embedRequest.run({}, render)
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
    const indexableShop =
      url.hostname === "shop.tngo.tv" &&
      (url.pathname === "/shop" ||
        (url.pathname.startsWith("/shop/") &&
          !url.pathname.startsWith("/shop/cart") &&
          !url.pathname.startsWith("/shop/checkout") &&
          !url.pathname.startsWith("/shop/orders") &&
          !url.pathname.startsWith("/shop/cms")));
    // Only the news section of tngo.tv and public shop.tngo.tv pages are indexable; everything else stays noindex.
    // prettier-ignore
    if (!isIndexableNewsPath(url.hostname, url.pathname) && !indexableShop) headers.set("x-robots-tag", "noindex, nofollow, noarchive, noimageindex");
    if (embedOrigin) headers.set("cache-control", "private, no-store");
    const personalize = applySecurityHeaders(headers, request, embedOrigin);
    const delivery = new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
    return personalize ? personalize(delivery) : delivery;
  },

  /** Scheduled cron handler: news sync, scheduled news publish, media recovery, account purge, and H5P draft cleanup. */
  async scheduled(event: { cron: string }, env: Env, ctx: ExecutionContext): Promise<void> {
    if (event.cron === "0 10 * * 1" || event.cron === "*/30 4-9 * * 1") {
      ctx.waitUntil(syncNews(env, 10 * 60).catch((error) => logError("cron.syncNews", error)));
      return;
    }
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
    if (env.CLERK_SECRET_KEY) {
      const secretKey = env.CLERK_SECRET_KEY;
      ctx.waitUntil(
        Promise.all([import("@clerk/backend"), import("../lib/server/account-deletion")])
          .then(([{ createClerkClient }, { runAccountPurgeBatch }]) => {
            const clerk = createClerkClient({ secretKey });
            return runAccountPurgeBatch(env.DB, (id) => clerk.users.deleteUser(id));
          })
          .catch((error) => logError("cron.runAccountPurgeBatch", error)),
      );
    }
    ctx.waitUntil(
      import("../lib/server/academy-h5p-lifecycle")
        .then(({ collectH5pDrafts }) => collectH5pDrafts(env.DB, env.BUCKET))
        .catch((error) => logError("cron.collectH5pDrafts", error)),
    );
  },
};

export default worker;
