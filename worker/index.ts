/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

import { embedClient, EMBED_REFUSAL_MESSAGE } from "../lib/server/embed-client";

interface Env {
  TNGO_EMBED_CLIENTS?: string;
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

    let framePolicy: string | undefined;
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
      framePolicy = `frame-ancestors ${client.origin}`;
    }

    const response = await handler.fetch(request, env, ctx);
    const headers = new Headers(response.headers);
    if (framePolicy) {
      headers.set("content-security-policy", framePolicy);
      headers.set("cache-control", "private, no-store");
      headers.set("referrer-policy", "strict-origin-when-cross-origin");
    }
    headers.set("x-robots-tag", "noindex, nofollow, noarchive, noimageindex");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};

export default worker;
