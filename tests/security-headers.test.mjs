import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { load } from "./helpers/studios-fixture.mjs";

const { applySecurityHeaders } = await load("worker/security-headers.ts", {
  applyPublicHtmlHeaders: () => {},
});
const worker = await readFile(new URL("../worker/index.ts", import.meta.url), "utf8");

const requiredHosts = [
  "https://*.mux.com",
  "https://js.stripe.com",
  "https://checkout.stripe.com",
  "https://*.protect.clerk.com",
  "https://clerk.tngo.tv",
  "https://clerk.tngo.tv",
  "https://challenges.cloudflare.com",
  "https://img.clerk.com",
  "https://us.i.posthog.com",
  "https://us-assets.i.posthog.com",
  "https://static.cloudflareinsights.com",
];

test("public pages get the security headers and keep stricter policies", () => {
  const headers = new Headers();
  applySecurityHeaders(headers, new Request("https://tngo.tv/watch"));
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
  const permissions = headers.get("permissions-policy");
  assert.match(permissions, /camera=\(\)/);
  assert.match(permissions, /microphone=\(\)/);
  assert.match(permissions, /geolocation=\(\)/);
  assert.match(permissions, /payment=\(self "https:\/\/js\.stripe\.com"\)/);
  const csp = headers.get("content-security-policy");
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /font-src 'self'/);
  // WebAssembly runs the chat encryption. JavaScript eval stays forbidden.
  assert.doesNotMatch(csp, /'unsafe-eval'/);
  assert.match(csp, /script-src 'self' 'wasm-unsafe-eval' /);
  assert.doesNotMatch(csp, /cloudflarestream|videodelivery/);
  for (const host of requiredHosts) assert.ok(csp.includes(host), host);
  const directives = new Map(
    csp.split("; ").map((value) => {
      const [name, ...sources] = value.split(" ");
      return [name, sources];
    }),
  );
  assert.ok(directives.get("script-src").includes("https://us-assets.i.posthog.com"));
  assert.ok(directives.get("script-src").includes("https://static.cloudflareinsights.com"));
  assert.ok(directives.get("connect-src").includes("https://us-assets.i.posthog.com"));
  assert.ok(directives.get("connect-src").includes("https://inferred.litix.io"));
  assert.deepEqual(
    directives.get("connect-src").filter((source) => source.includes("tervory")),
    ["https://app.tervory.com/join/"],
  );
  assert.deepEqual(directives.get("default-src"), ["'self'"]);
  assert.ok(!directives.get("script-src").includes("https://*.posthog.com"));

  const locked = new Headers({
    "content-security-policy": "default-src 'none'; sandbox",
    "referrer-policy": "no-referrer",
    "strict-transport-security": "max-age=60",
  });
  applySecurityHeaders(locked, new Request("https://tngo.tv/private.pdf"));
  assert.equal(locked.get("content-security-policy"), "default-src 'none'; sandbox");
  assert.equal(locked.get("referrer-policy"), "no-referrer");
  assert.equal(locked.get("strict-transport-security"), "max-age=60");
  assert.equal(locked.get("x-content-type-options"), "nosniff");
});

test("HSTS is only added on the public HTTPS sites", () => {
  for (const url of [
    "https://tngo.tv/",
    "https://www.tngo.tv/",
    "https://tngo.tv/news",
    "https://www.tngo.tv/",
  ]) {
    const headers = new Headers();
    applySecurityHeaders(headers, new Request(url));
    assert.equal(
      headers.get("strict-transport-security"),
      "max-age=31536000; includeSubDomains",
      url,
    );
  }
  for (const url of [
    "http://tngo.tv/",
    "http://127.0.0.1:5173/",
    "https://preview.example.workers.dev/",
  ]) {
    const headers = new Headers();
    applySecurityHeaders(headers, new Request(url));
    assert.equal(headers.get("strict-transport-security"), null, url);
  }
});

test("the worker applies the headers without dropping the news robots rule", () => {
  assert.match(worker, /applySecurityHeaders\(headers, request, embedOrigin\)/);
  assert.match(
    worker,
    /if \(!indexablePublicRequest\(url\.hostname, url\.pathname, env\.TNGO_PUBLIC_INDEXING_ENABLED\)\)\s+headers\.set\("x-robots-tag", "noindex, nofollow, noarchive, noimageindex"\)/,
  );
  assert.doesNotMatch(worker, /sk_live_|pk_live_|MUX_SIGNING_PRIVATE_KEY\s*=\s*["'][^"']+/);
});

test("stateless CSRF tokens validate, reject tampering/expiry, and internal header never leaks", async () => {
  const { issueCsrfToken, verifyCsrfToken } = await load("lib/server/csrf.ts");
  const env = { TRIGGER_SESSION_SECRET: ["unit", "csrf", "fixture"].join("-") };
  const now = 1_766_000_000_000;
  const token = await issueCsrfToken(env, now);
  assert.equal(await verifyCsrfToken(token, env, now + 60_000), true);
  assert.equal(
    await verifyCsrfToken(token.slice(0, -1) + (token.endsWith("0") ? "1" : "0"), env, now),
    false,
  );
  assert.equal(
    await verifyCsrfToken(token, { TRIGGER_SESSION_SECRET: ["other", "fixture"].join("-") }, now),
    false,
  );
  assert.equal(await verifyCsrfToken(token, env, now + 3 * 60 * 60 * 1000), false);

  const headers = new Headers({
    "content-type": "text/html; charset=utf-8",
    "x-tngo-csrf-token": token,
  });
  applySecurityHeaders(headers, new Request("https://tngo.tv/sign-up"));
  assert.equal(headers.get("x-tngo-csrf-token"), null);
  const csp = headers.get("content-security-policy") ?? "";
  assert.match(csp, /style-src 'self'(?:;|$)/);
  assert.match(csp, /style-src-attr 'unsafe-inline'/);
});
