import { merchandiseReturnRedirect } from "./merchandise-return";
import { legacyWebsiteRedirect, serviceEntryRedirect } from "./site-origin";
import { withPageRecovery } from "./page-recovery";
import { ownerBackup, type OwnerBackupEnv } from "./owner-backup";
/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

import { handleCustomerAuthentication } from "../lib/server/clerk-customer";

interface Env extends OwnerBackupEnv {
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

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const serviceEntry = serviceEntryRedirect(request);
    if (serviceEntry) return serviceEntry;
    const legacy = legacyWebsiteRedirect(request);
    if (legacy) return legacy;
    const paymentReturn = merchandiseReturnRedirect(request);
    if (paymentReturn) return paymentReturn;
    const backup = await ownerBackup(request, env);
    if (backup) return backup;
    const url = new URL(request.url);

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }

    const response = await withPageRecovery(request, () => handleCustomerAuthentication(request, env, () => handler.fetch(request, env, ctx)));
    const headers = new Headers(response.headers);
    headers.set("x-robots-tag", "noindex, nofollow, noarchive, noimageindex");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};

export default worker;
