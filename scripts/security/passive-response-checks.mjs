import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";

export const expected = [
  ["/", 200, { page: "Public browse" }],
  ["/calendar", 200, { events: [{ name: "Community gathering", venue: "Main hall" }] }],
  ["/watch", 200, { page: "Watch" }],
  ["/social/security", 200, { page: "Security and data handling" }],
  ["/api/social/chat", 401, { error: "SIGN_IN_REQUIRED" }],
  ["/brands", 200, { page: "Brands" }],
];

export function checkResponses(snapshot) {
  assert.equal(snapshot.kind, "synthetic-release-responses-v1");
  assert.equal(snapshot.responses.length, expected.length, "Every fixed response must be present");
  expected.forEach(([path, status, body], index) => {
    const response = snapshot.responses[index];
    assert.equal(response.path, path, "Unexpected or missing fixed path");
    assert.equal(response.status, status, `${path}: unexpected status`);
    // Exact fixtures detect extra private fields without printing the response/body.
    assert.ok(
      JSON.stringify(response.body) === JSON.stringify(body),
      `${path}: data contract differs`,
    );
    const headers = Object.fromEntries(
      Object.entries(response.headers).map(([key, value]) => [key.toLowerCase(), value]),
    );
    const csp = headers["content-security-policy"] ?? "";
    assert.match(csp, /(?:^|;)\s*default-src 'self'(?:;|$)/);
    assert.match(csp, /(?:^|;)\s*object-src 'none'(?:;|$)/);
    assert.match(csp, /(?:^|;)\s*frame-ancestors 'none'(?:;|$)/);
    assert.ok(!/unsafe-inline|unsafe-eval|\*/.test(csp), `${path}: unexpected CSP source`);
    const hsts = /(?:^|;)\s*max-age=(\d+)(?:;|$)/i.exec(headers["strict-transport-security"] ?? "");
    assert.ok(hsts && Number(hsts[1]) >= 31536000, `${path}: HSTS missing/short`);
    assert.equal(headers["x-content-type-options"], "nosniff");
    assert.ok(
      !Object.hasOwn(headers, "access-control-allow-origin"),
      `${path}: fixture should not grant cross-origin access`,
    );
    assert.ok(
      !Object.hasOwn(headers, "access-control-allow-credentials"),
      `${path}: unexpected CORS credentials`,
    );
    const cookies = headers["set-cookie"] ?? [];
    assert.ok(Array.isArray(cookies), "Cookies must remain separate header values");
    for (const cookie of cookies) {
      assert.match(cookie, /;\s*Secure(?:;|$)/i);
      assert.match(cookie, /;\s*HttpOnly(?:;|$)/i);
      assert.match(cookie, /;\s*SameSite=(?:Lax|Strict)(?:;|$)/i);
    }
    if (status === 401) assert.match(headers["cache-control"] ?? "", /(?:^|,)\s*no-store(?:,|$)/);
  });
  return {
    checked: expected.length,
    evidence:
      "Offline synthetic contracts only; no live headers, auth boundary or PII-absence certification",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const args = process.argv.slice(2);
    assert.ok(
      args.length === 0 || (args.length === 2 && args[0] === "--fixture"),
      "Usage: passive-response-checks.mjs [--fixture local.json]",
    );
    const path =
      args[1] ?? fileURLToPath(new URL("./fixtures/release-responses.json", import.meta.url));
    assert.ok(!/^[a-z]+:\/\//i.test(path), "Only local fixture files are accepted");
    console.log(JSON.stringify(checkResponses(JSON.parse(readFileSync(path, "utf8")))));
  } catch {
    console.error(
      "FAIL: passive fixture contract/header mismatch or invalid local input; response values redacted",
    );
    process.exitCode = 1;
  }
}
