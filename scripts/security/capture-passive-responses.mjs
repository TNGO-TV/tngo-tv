import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

// One ordinary anonymous GET per fixed route. No discovery, retries, redirects,
// credentials, query parameters, submitted forms, or asset/script execution.
export const passivePaths = Object.freeze([
  "/",
  "/sign-in",
  "/sign-up",
  "/account/delete",
  "/api/auth/session",
  "/api/social/e2ee",
  "/social/security",
  "/watch",
  "/social",
  "/calendar",
  "/shop",
]);
// Canonical URLs preserve the application's HTTPS/header behavior. In local_build
// they are dispatched ONLY to the built Worker's 127.0.0.1 listener, never DNS.
export const passiveUrls = Object.freeze(passivePaths.map((path) => "https://tngo.tv" + path));
export function checkTarget(target) {
  assert.ok(["local_build", "public_origin"].includes(target), "Invalid passive target");
  return target;
}

function sanitizePublicCopy(text) {
  return text
    .replaceAll("privacy@tngo.tv", "[public mailbox]")
    .replaceAll("for example +1 202 555 0123", "for example [phone example]")
    .replace(
      /placeholder=(["'])(?:director@yourclub\.com|\+1 202 555 0123)\1/g,
      'placeholder="[example]"',
    );
}

// Detect personal/contact and private session fields before persisting anything.
// The published privacy role mailbox is public policy copy, not a person's address;
// it is also removed from the HAR. These patterns are not universal PII certification.
export function checkNoPrivateData(text) {
  const decoded = sanitizePublicCopy(
    text
      .replace(/\\u([a-f0-9]{4})/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
      .replace(/\\"/g, '"')
      .replace(/&quot;|&#34;/gi, '"')
      .replace(/&#64;|&#x40;|&commat;/gi, "@"),
  );
  assert.doesNotMatch(decoded, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  assert.doesNotMatch(
    decoded,
    /(?:"|\b)(?:email|phone|phoneNumber|address|fullName|userId|accountId|account_user_id|privateKey|accessToken|refreshToken|sessionToken|password)"?\s*:\s*"[^"\s][^"]*"/i,
  );
  assert.doesNotMatch(decoded, /"signedIn"\s*:\s*true/i);
  assert.doesNotMatch(
    decoded,
    /\bBearer\s+[A-Za-z0-9._~-]+|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  );
  assert.doesNotMatch(decoded, /(?:tel:\+?|\+\d{1,3}[ -])\d[\d ()-]{6,}\d/i);
}

export async function captureLocalResponses(pause = delay) {
  const { triggerWorker } = await import("../../tests/helpers/trigger-worker.mjs");
  const cleanup = [];
  let closing;
  const close = () =>
    (closing ??= (async () => {
      for (const dispose of cleanup.reverse()) await dispose();
    })());
  const terminate = () => {
    void close().finally(() => process.exit(143));
  };
  const interrupt = () => {
    void close().finally(() => process.exit(130));
  };
  process.once("SIGTERM", terminate);
  process.once("SIGINT", interrupt);
  try {
    const fixture = await triggerWorker({ after: (fn) => cleanup.push(fn) }, []);
    const listener = new URL((await fixture.runtime.ready).origin);
    assert.equal(listener.hostname, "127.0.0.1");
    assert.equal(listener.protocol, "https:");
    const result = await captureResponses(
      async (url, options) => {
        assert.ok(passiveUrls.includes(url));
        return fixture.runtime.dispatchFetch(url, options);
      },
      pause,
      "local_build",
    );
    // The fixture rejects external providers. Anonymous capture must not even
    // use its local identity issuer; no sign-in or session is created.
    assert.equal(fixture.outboundCalls.length, 0, "Unexpected outbound request");
    return result;
  } finally {
    process.off("SIGTERM", terminate);
    process.off("SIGINT", interrupt);
    await close();
  }
}

export function checkAnonymousResponse(url, status, headers, body) {
  assert.ok(passiveUrls.includes(url), "Response outside fixed scope");
  const path = new URL(url).pathname;
  assert.ok(!headers.has("cf-mitigated"), "Challenge response");
  assert.doesNotMatch(
    body,
    /<title[^>]*>\s*(?:Just a moment|Attention Required)|(?:window\.)?_cf_chl_opt|\/cdn-cgi\/challenge-platform/i,
  );
  checkNoPrivateData(body);
  for (const [name, value] of headers) if (name !== "set-cookie") checkNoPrivateData(value);
  const csp = headers.get("content-security-policy") ?? "";
  const directives = new Map(
    csp.split(";").map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
  assert.ok(directives.get("default-src")?.some((s) => ["'self'", "'none'"].includes(s)));
  assert.deepEqual(directives.get("object-src"), ["'none'"]);
  assert.ok(directives.get("frame-ancestors")?.length);
  assert.ok(directives.get("frame-ancestors").every((s) => ["'self'", "'none'"].includes(s)));
  for (const name of ["default-src", "script-src", "script-src-elem"]) {
    assert.ok(
      !(directives.get(name) ?? []).some((s) =>
        ["*", "http:", "https:", "'unsafe-eval'", "'unsafe-inline'"].includes(s),
      ),
    );
  }
  const hsts = /(?:^|;)\s*max-age=(\d+)(?:;|$)/i.exec(
    headers.get("strict-transport-security") ?? "",
  );
  assert.ok(hsts && Number(hsts[1]) >= 31536000);
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.ok(["DENY", "SAMEORIGIN"].includes(headers.get("x-frame-options")));
  const permissions = headers.get("permissions-policy") ?? "";
  for (const feature of ["camera", "microphone", "geolocation", "usb"]) {
    assert.match(permissions, new RegExp("(?:^|,)\\s*" + feature + "=\\(\\s*\\)(?:,|$)", "i"));
  }
  assert.ok(
    ["no-referrer", "same-origin", "strict-origin", "strict-origin-when-cross-origin"].includes(
      headers.get("referrer-policy"),
    ),
  );
  assert.ok(!headers.has("access-control-allow-origin"));
  assert.ok(!headers.has("access-control-allow-credentials"));
  for (const cookie of headers.getSetCookie()) {
    assert.match(cookie, /;\s*Secure(?:;|$)/i);
    assert.match(cookie, /;\s*HttpOnly(?:;|$)/i);
    assert.match(cookie, /;\s*SameSite=(?:Lax|Strict)(?:;|$)/i);
    assert.doesNotMatch(cookie, /;\s*Domain=/i);
    assert.match(cookie, /^[!#$%&'*+.^_`|~A-Za-z0-9-]+=[^;]*(?:;|$)/);
    checkNoPrivateData(cookie.slice(cookie.indexOf(";")));
  }
  if (path.startsWith("/api/") || ["/sign-in", "/sign-up", "/account/delete"].includes(path)) {
    assert.match(headers.get("cache-control") ?? "", /(?:^|,)\s*no-store(?:,|$)/i);
  }
  if (path.startsWith("/api/")) {
    assert.match(headers.get("content-type") ?? "", /^application\/json\b/i);
    const data = JSON.parse(body);
    if (path === "/api/auth/session") {
      assert.equal(status, 200);
      assert.deepEqual(data, { signedIn: false, userId: null, expiresAt: null });
    } else {
      assert.equal(status, 401);
      assert.equal(data.error, "AUTHENTICATION_REQUIRED");
      assert.ok(Object.keys(data).every((key) => ["error", "message", "code"].includes(key)));
    }
  } else {
    assert.equal(status, 200);
    assert.match(headers.get("content-type") ?? "", /^text\/html\b/i);
  }
}

export async function captureResponses(fetchImpl, pause = delay, target = "local_build") {
  checkTarget(target);
  assert.equal(typeof fetchImpl, "function", "An explicit capture transport is required");
  const entries = [],
    results = [];
  for (const url of passiveUrls) {
    const started = new Date();
    // The signal covers body consumption too; cap each decoded response at 2 MiB.
    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "manual",
      credentials: "omit",
      headers: { Accept: "text/html, application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    let body = "",
      size = 0;
    const decoder = new TextDecoder();
    for await (const chunk of response.body) {
      size += chunk.length;
      assert.ok(size <= 2 * 1024 * 1024, "Response exceeds capture limit");
      body += decoder.decode(chunk, { stream: true });
    }
    body += decoder.decode();
    let passed = true;
    try {
      checkAnonymousResponse(url, response.status, response.headers, body);
    } catch {
      passed = false;
    } // Never log response contents, cookies or assertion values.
    results.push({ url, status: response.status, passed });
    if (!passed) {
      await pause(1000);
      continue; // Invalid response contents never enter a HAR.
    }
    const headers = [...response.headers]
      .filter(([name]) =>
        [
          "content-type",
          "content-security-policy",
          "strict-transport-security",
          "x-frame-options",
          "x-content-type-options",
          "referrer-policy",
          "permissions-policy",
          "cache-control",
          "pragma",
          "expires",
          "access-control-allow-origin",
          "access-control-allow-credentials",
        ].includes(name),
      )
      .map(([name, value]) => ({ name, value }));
    headers.push(
      ...response.headers.getSetCookie().map((value) => ({
        name: "set-cookie",
        value: value.replace(/^([^=]+)=([^;]*)/, "$1=[redacted]"),
      })),
    );
    const sanitizedBody = sanitizePublicCopy(body);
    const sanitizedSize = Buffer.byteLength(sanitizedBody);
    entries.push({
      startedDateTime: started.toISOString(),
      time: Date.now() - started.getTime(),
      request: {
        method: "GET",
        url,
        httpVersion: "HTTP/1.1",
        headers: [],
        cookies: [],
        queryString: [],
        headersSize: -1,
        bodySize: 0,
      },
      response: {
        status: response.status,
        statusText: response.status === 200 ? "OK" : "Unauthorized",
        httpVersion: "HTTP/1.1",
        headers,
        cookies: [],
        content: {
          size: sanitizedSize,
          mimeType: response.headers.get("content-type") ?? "",
          text: sanitizedBody,
        },
        redirectURL: "",
        headersSize: -1,
        bodySize: sanitizedSize,
      },
      cache: {},
      timings: { send: 0, wait: 0, receive: Date.now() - started.getTime() },
    });
    await pause(1000);
  }
  return {
    har: results.every((r) => r.passed)
      ? {
          log: {
            version: "1.2",
            creator: { name: "TNGO bounded passive capture", version: "1" },
            entries,
          },
        }
      : null,
    summary: {
      target,
      checked: results.length,
      passed: results.every((r) => r.passed),
      responses: results,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [privateDir, summaryDir, target = "local_build"] = process.argv.slice(2);
    assert.ok(privateDir && summaryDir && [4, 5].includes(process.argv.length));
    checkTarget(target);
    process.chdir(resolve(dirname(fileURLToPath(import.meta.url)), "../.."));
    rmSync(join(privateDir, "capture.har"), { force: true });
    const { har, summary } =
      target === "local_build"
        ? await captureLocalResponses()
        : await captureResponses(fetch, delay, target);
    mkdirSync(privateDir, { recursive: true, mode: 0o700 });
    mkdirSync(summaryDir, { recursive: true });
    if (har && summary.passed)
      writeFileSync(join(privateDir, "capture.har"), JSON.stringify(har), { mode: 0o600 });
    writeFileSync(join(summaryDir, "responses.json"), JSON.stringify(summary, null, 2) + "\n");
    console.log(`Checked ${summary.checked} fixed anonymous responses; passed=${summary.passed}`);
    if (!summary.passed) process.exitCode = 1;
  } catch {
    console.error("Passive response capture failed; details redacted.");
    process.exitCode = 1;
  }
}
