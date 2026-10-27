import { enforceBetaGate, betaPublicAsset, betaPublicPath } from "../lib/server/beta-gate";
import { betaGateEnabled } from "../lib/domain/beta";
import { cachedWatch } from "./watch-cache";
import { applySecurityHeaders } from "./security-headers";
import { merchandiseReturnRedirect } from "./merchandise-return";
import { legacyWebsiteRedirect, serviceEntryRedirect } from "./site-origin";
import { withPageRecovery } from "./page-recovery";
import { withBrandPageCache } from "./brand-page-cache";
declare const __TNGO_BRANDS_BUILD__: string;
import { ownerBackup, type OwnerBackupEnv } from "./owner-backup";
/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

import { handleCustomerAuthentication } from "../lib/server/clerk-customer";
import { syncNewsFromNotion, triggersNewsSync } from "../lib/server/news-sync";
import { isIndexableNewsPath } from "../lib/domain/news";

interface Env extends OwnerBackupEnv {
  BETA_GATE?: string;
  CLERK_PUBLISHABLE_KEY?: string;
  CLERK_SECRET_KEY?: string;
  TNGO_CLERK_ENABLED?: string;
  ASSETS: Fetcher;
  DB: D1Database;
  BUCKET: R2Bucket;
  TNGO_BOOTSTRAP_OWNER_EMAIL?: string;
  TNGO_MEDIA_SOURCE_SIGNING_SECRET?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_STREAM_API_TOKEN?: string;
  CLOUDFLARE_STREAM_WEBHOOK_SECRET?: string;
  CLOUDFLARE_STREAM_CUSTOMER_CODE?: string;
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_TEST_WEBHOOK_SECRET?: string;
  STRIPE_TEST_CHECKOUT_ENABLED?: string;
  NOTION_TOKEN?: string;
  TNGO_ENVIRONMENT?: string;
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
function syncNews(env: Env, minIntervalSeconds: number) {
  if (!env.NOTION_TOKEN) return Promise.resolve();
  return syncNewsFromNotion({
    db: env.DB, token: env.NOTION_TOKEN, minIntervalSeconds,
    mode: env.TNGO_ENVIRONMENT === "test" ? "test" : "live",
    storeImage: async (key, bytes, contentType) => { await env.BUCKET.put(key, bytes, { httpMetadata: { contentType } }); },
  }).catch(() => undefined);
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const secure = (response: Response) => {
      const headers = new Headers(response.headers);
      applySecurityHeaders(headers, request);
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    };
    const serviceEntry = serviceEntryRedirect(request);
    if (serviceEntry) return secure(serviceEntry);
    const legacy = legacyWebsiteRedirect(request);
    if (legacy) return secure(legacy);
    const paymentReturn = merchandiseReturnRedirect(request);
    if (paymentReturn) return secure(paymentReturn);
    const backup = await ownerBackup(request, env);
    if (backup) return secure(backup);
    const url = new URL(request.url);
    if (request.method === "GET" && triggersNewsSync(url.pathname)) ctx.waitUntil(syncNews(env, 15 * 60));

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return secure(await handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths));
    }

    const cache = typeof caches === "undefined" ? undefined : (caches as CacheStorage & { default?: Cache }).default;
    const gated = betaGateEnabled(env.BETA_GATE) && !betaPublicAsset(url.pathname);
    const render = () => withPageRecovery(request, () => handleCustomerAuthentication(request, env, async () => {
      const gate = await enforceBetaGate(request, env.DB, env.BETA_GATE);
      return gate ?? handler.fetch(request, env, ctx);
    }, gated && !betaPublicPath(url.pathname)));
    const response = gated ? await render() : await withBrandPageCache(request, env.DB, cache,
      typeof __TNGO_BRANDS_BUILD__ === "string" ? __TNGO_BRANDS_BUILD__ : "development",
      () => cache ? cachedWatch(request, env.DB, cache, render) : render(),
      promise => ctx.waitUntil(promise));
    const headers = new Headers(response.headers);
    if (gated) headers.set("cache-control", "private, no-store");
    // Only the news section of the live site is indexable; everything else, and all of the test site, stays noindex.
    if (!isIndexableNewsPath(url.hostname, url.pathname)) headers.set("x-robots-tag", "noindex, nofollow, noarchive, noimageindex");
    applySecurityHeaders(headers, request);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },

  /** Monday-morning cron (configured on the live Worker): import newly approved articles. */
  async scheduled(_event: unknown, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(syncNews(env, 10 * 60));
  },
};

export default worker;
