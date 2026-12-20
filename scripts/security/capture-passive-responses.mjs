import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

// One ordinary anonymous GET per fixed route. No discovery, retries, redirects,
// credentials, query parameters, submitted forms, or asset/script execution.
export const passiveUrls = [
  ...[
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
  ].map((path) => "https://tngo.tv" + path),
  "https://shop.tngo.tv/",
];

export function checkAnonymousResponse(url, status, headers, body) {
  assert.ok(passiveUrls.includes(url), "Response outside fixed scope");
  const path = new URL(url).pathname;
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
  }
  if (path.startsWith("/api/")) {
    assert.match(headers.get("cache-control") ?? "", /(?:^|,)\s*no-store(?:,|$)/);
    assert.match(headers.get("content-type") ?? "", /^application\/json\b/i);
    const data = JSON.parse(body);
    if (path === "/api/auth/session") {
      assert.equal(status, 200);
      assert.deepEqual(data, { signedIn: false, userId: null, expiresAt: null });
    } else {
      assert.equal(status, 401);
      assert.equal(typeof data.error, "string");
      assert.ok(Object.keys(data).every((key) => ["error", "message", "code"].includes(key)));
    }
  } else {
    assert.equal(status, 200);
    assert.match(headers.get("content-type") ?? "", /^text\/html\b/i);
  }
}

export async function captureResponses(fetchImpl = fetch, pause = delay) {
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
    const headers = [...response.headers]
      .filter(([name]) => name !== "set-cookie")
      .map(([name, value]) => ({ name, value }));
    headers.push(
      ...response.headers.getSetCookie().map((value) => ({ name: "set-cookie", value })),
    );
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
        statusText: response.statusText,
        httpVersion: "HTTP/1.1",
        headers,
        cookies: [],
        content: { size, mimeType: response.headers.get("content-type") ?? "", text: body },
        redirectURL: response.headers.get("location") ?? "",
        headersSize: -1,
        bodySize: size,
      },
      cache: {},
      timings: { send: 0, wait: 0, receive: Date.now() - started.getTime() },
    });
    await pause(1000);
  }
  return {
    har: {
      log: {
        version: "1.2",
        creator: { name: "TNGO bounded passive capture", version: "1" },
        entries,
      },
    },
    summary: {
      checked: results.length,
      passed: results.every((r) => r.passed),
      responses: results,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [privateDir, summaryDir] = process.argv.slice(2);
    assert.ok(privateDir && summaryDir && process.argv.length === 4);
    const { har, summary } = await captureResponses();
    mkdirSync(privateDir, { recursive: true, mode: 0o700 });
    mkdirSync(summaryDir, { recursive: true });
    writeFileSync(join(privateDir, "capture.har"), JSON.stringify(har), { mode: 0o600 });
    writeFileSync(join(summaryDir, "responses.json"), JSON.stringify(summary, null, 2) + "\n");
    console.log(`Checked ${summary.checked} fixed anonymous responses; passed=${summary.passed}`);
    if (!summary.passed) process.exitCode = 1;
  } catch {
    console.error("Passive response capture failed; details redacted.");
    process.exitCode = 1;
  }
}
