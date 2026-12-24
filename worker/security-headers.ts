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
  // 'wasm-unsafe-eval' lets the chat encryption run. It doesn't allow eval() of JavaScript.
  "script-src 'self' 'wasm-unsafe-eval' blob: https://js.stripe.com https://*.js.stripe.com https://m.stripe.network https://challenges.cloudflare.com https://*.protect.clerk.com https://clerk.tngo.tv https://us-assets.i.posthog.com https://static.cloudflareinsights.com",
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https://img.clerk.com https://*.stripe.com https://*.mux.com",
  "media-src 'self' blob: https://*.mux.com",
  // The news sign-up box in the footer sends to TNGO's sign-up page in Trigger CRM.
  // Signed Mux playbacks use their playback ID for attribution on the inferred collector.
  "connect-src 'self' https://app.tervory.com/join/ https://*.mux.com https://inferred.litix.io https://api.stripe.com https://r.stripe.com https://q.stripe.com https://m.stripe.network https://merchant-ui-api.stripe.com https://maps.googleapis.com https://*.protect.clerk.com https://*.protect.clerk.com:* https://api.clerk.com https://clerk.tngo.tv https://clerk-telemetry.com https://*.clerk-telemetry.com https://challenges.cloudflare.com https://us.i.posthog.com https://us-assets.i.posthog.com",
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

const HSTS_HOSTS = new Set(["tngo.tv", "www.tngo.tv", "shop.tngo.tv"]);

export function applySecurityHeaders(headers: Headers, request: Request, embedOrigin?: string) {
  const policy = embedOrigin
    ? CONTENT_SECURITY_POLICY.replace(
        "frame-ancestors 'self'",
        `frame-ancestors ${embedOrigin}`,
      ).replace("img-src 'self'", "img-src https: 'self'")
    : CONTENT_SECURITY_POLICY;
  const storedNonce = headers.get("x-tngo-render-nonce");
  headers.delete("x-tngo-render-nonce");
  const csrfToken = headers.get("x-tngo-csrf-token");
  headers.delete("x-tngo-csrf-token");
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
  const isHtml = headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "text/html";
  const applyNonce =
    isHtml && ownPolicy && Boolean(storedNonce) && /^[A-Za-z0-9+/]{24}$/.test(storedNonce ?? "");
  if (!applyNonce && !(isHtml && csrfToken)) return;
  let nonce = "";
  if (applyNonce) {
    nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))));
    headers.set(
      "content-security-policy",
      policy
        .replace("script-src 'self'", "script-src 'self' 'nonce-" + nonce + "'")
        .replace("style-src 'self'", "style-src 'self' 'nonce-" + nonce + "'"),
    );
    // The Cache API retains the render copy; downstream caches must not replay a delivered nonce.
    headers.set("cache-control", "private, no-store, no-transform");
    for (const name of ["content-length", "etag", "last-modified"]) headers.delete(name);
  }
  return (response: Response) => {
    const rewriter = new HTMLRewriter();
    if (applyNonce) {
      rewriter
        .on("script[nonce]", {
          element(script) {
            if (script.getAttribute("nonce") === storedNonce) script.setAttribute("nonce", nonce);
          },
        })
        .on("style[nonce]", {
          element(style) {
            if (style.getAttribute("nonce") === storedNonce) style.setAttribute("nonce", nonce);
          },
        });
    }
    if (csrfToken) {
      rewriter.on("input[name='csrf_token'][data-tngo-csrf]", {
        element(input) {
          input.setAttribute("value", csrfToken);
        },
      });
    }
    return rewriter.transform(response);
  };
}
