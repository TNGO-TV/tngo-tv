import { publicSectionLink } from "../lib/domain/section-urls";
import { applyPublicHtmlHeaders } from "./public-document";

/**
 * Security headers for TNGO pages. Existing stricter policies are left in place
 * (private downloads and the recovery page already set their own).
 * Stripe.js is allowed because checkout uses Stripe test keys in application code;
 * the header cannot tell a test key from a live key.
 */

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'self'",
  "form-action 'self'",
  // App Router and Clerk inject inline scripts and styles. External scripts stay limited.
  "script-src 'self' blob: https://js.stripe.com https://*.js.stripe.com https://m.stripe.network https://challenges.cloudflare.com https://*.protect.clerk.com https://clerk.tngo.tv https://us-assets.i.posthog.com https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https://img.clerk.com https://*.stripe.com https://*.mux.com",
  "media-src 'self' blob: https://*.mux.com https://*.cloudflarestream.com",
  "connect-src 'self' https://*.mux.com https://*.cloudflarestream.com https://*.videodelivery.net https://upload.videodelivery.net https://upload.cloudflarestream.com https://api.stripe.com https://r.stripe.com https://q.stripe.com https://m.stripe.network https://merchant-ui-api.stripe.com https://maps.googleapis.com https://*.protect.clerk.com https://*.protect.clerk.com:* https://api.clerk.com https://clerk.tngo.tv https://clerk-telemetry.com https://*.clerk-telemetry.com https://challenges.cloudflare.com https://us.i.posthog.com https://us-assets.i.posthog.com",
  "frame-src 'self' https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://checkout.stripe.com https://challenges.cloudflare.com https://*.protect.clerk.com https://clerk.tngo.tv",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
].join("; ");

const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "autoplay=(self)",
  "camera=()",
  "fullscreen=(self)",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  'payment=(self "https://js.stripe.com")',
  "usb=()",
].join(", ");

const HSTS_HOSTS = new Set(["tngo.tv", "www.tngo.tv"]);

export function applySecurityHeaders(headers: Headers, request: Request, embedOrigin?: string) {
  const policy = embedOrigin
    ? CONTENT_SECURITY_POLICY.replace(
        "frame-ancestors 'self'",
        `frame-ancestors ${embedOrigin}`,
      ).replace("img-src 'self'", "img-src https: 'self'")
    : CONTENT_SECURITY_POLICY;
  const storedNonce = headers.get("x-tngo-render-nonce");
  headers.delete("x-tngo-render-nonce");
  const ownPolicy = !headers.has("content-security-policy");
  headers.set("x-content-type-options", "nosniff");
  if (!headers.has("referrer-policy"))
    headers.set("referrer-policy", "strict-origin-when-cross-origin");
  if (!headers.has("permissions-policy")) headers.set("permissions-policy", PERMISSIONS_POLICY);
  if (!embedOrigin && !headers.has("x-frame-options")) headers.set("x-frame-options", "SAMEORIGIN");
  if (!headers.has("content-security-policy")) headers.set("content-security-policy", policy);
  const url = new URL(request.url);
  if (headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "text/html") {
    applyPublicHtmlHeaders(headers, request);
  }
  if (
    url.protocol === "https:" &&
    HSTS_HOSTS.has(url.hostname) &&
    !headers.has("strict-transport-security")
  ) {
    headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
  if (
    headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "text/html" ||
    !ownPolicy ||
    !storedNonce ||
    !/^[A-Za-z0-9+/]{24}$/.test(storedNonce)
  )
    return;
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
  headers.set(
    "content-security-policy",
    policy.replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'"),
  );
  // The Cache API retains the render copy; downstream caches must not replay a delivered nonce.
  headers.set("cache-control", "private, no-store, no-transform");
  for (const name of ["content-length", "etag", "last-modified"]) headers.delete(name);
  return (response: Response) => {
    const rewriter = new HTMLRewriter().on("script[nonce]", {
      element(script) {
        if (script.getAttribute("nonce") === storedNonce) script.setAttribute("nonce", nonce);
      },
    });
    if (url.origin === "https://tngo.tv") {
      rewriter.on('a[href^="/academy"], a[href^="/brands"], a[href^="/creators"]', {
        element(anchor) {
          const href = anchor.getAttribute("href");
          if (!href) return;
          const destination = publicSectionLink(href, url);
          if (new URL(destination, url).origin === url.origin) return;
          anchor.setAttribute("href", destination);
          if (!anchor.hasAttribute("target")) anchor.setAttribute("target", "_top");
        },
      });
    }
    return rewriter.transform(response);
  };
}
