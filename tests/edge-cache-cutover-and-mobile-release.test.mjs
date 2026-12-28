import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
const origin = "https://tngo.tv";
const catalog = "/api/v1/catalog/home";
const publicPolicy = "public, s-maxage=30, stale-while-revalidate=120";
test("offline gate checks actual journal, bindings and mobile policy and rejects drift", async () => {
  const { offline, inputs } = await import("../scripts/security/launch-cutover-check.mjs");
  offline(inputs());
  for (const change of [
    (x) => x.entries.splice(3, 1),
    (x) => x.files.splice(5, 1),
    (x) => delete x.config.images,
    (x) => (x.config.workers_dev = true),
    (x) => x.config.durable_objects.bindings.pop(),
    (x) => delete x.config.services,
    (x) => (x.config.services[0].service = "wrong-service"),
    (x) => x.config.services.push({ binding: "EXTRA", service: "tngo-erasure-admin" }),
    (x) => (x.config.services = [{ binding: "UNDECLARED" }]),
    (x) => (x.config.vars.LEGACY_AUTH = true),
    (x) => (x.settings = x.settings.replace("| `ASSETS`", "| `OTHER`")),
    (x) => (x.app.android.package = "example.invalid"),
    (x) => (x.eas.build.production.android.buildType = "apk"),
    (x) => x.app.android.blockedPermissions.pop(),
    (x) => x.app.ios.privacyManifests.NSPrivacyAccessedAPITypes.pop(),
  ]) {
    const x = inputs();
    change(x);
    assert.throws(() => offline(x));
  }
  assert.match(readFileSync("docs/handoff/MOBILE-STORE-COMPLIANCE-M16.md", "utf8"), /TestFlight/);
});

test("live checker rejects redirects, foreign origins and internal errors without sending credentials", async () => {
  const { live } = await import("../scripts/security/launch-cutover-check.mjs");
  let calls = 0;
  let body = "D1_ERROR";
  const respond = async (url, options) => {
    calls++;
    assert.equal(options.redirect, "manual");
    assert.equal(options.headers, undefined);
    return new Response(body, {
      headers: {
        "content-security-policy": "default-src 'self'; script-src 'nonce-fixture'",
        "x-content-type-options": "nosniff",
        "strict-transport-security": "max-age=123",
        "cache-control": url.endsWith(catalog) ? publicPolicy : "private, no-store",
        ...(url.endsWith(catalog) ? { "x-tngo-edge": "hit" } : {}),
        vary: "Cookie, Authorization",
      },
    });
  };
  await assert.rejects(live("https://other.example", respond));
  assert.equal(calls, 0);
  await assert.rejects(live(origin, respond));
  assert.equal(calls, 3);
  body = "safe";
  await live(origin, respond);
  assert.equal(calls, 6);
});

test("store gate binds proven target matrix and both platform scans to the actual candidate", async () => {
  const { mobileProof, inputs } = await import("../scripts/security/launch-cutover-check.mjs");
  const { REQUIRED_TARGETS, REQUIRED_WEB_COMPANIONS } =
    await import("../scripts/security/binary-provenance-gate.mjs");
  const sha = "a".repeat(40),
    android = "b".repeat(64),
    ios = "c".repeat(64);
  const scan = (platform, artifactSha256) => ({
    platform,
    artifactSha256,
    abis: ["arm64-v8a"],
    assessedAt: new Date().toISOString(),
    scannerImage: "scan@sha256:" + android,
    score: 91,
    high: 0,
    passed: true,
  });
  const targets = Object.fromEntries(
    REQUIRED_TARGETS.map((name) => [
      name,
      { sha256: ios, descriptorSha256: ios, bindingsSha256: android },
    ]),
  );
  const webCompanions = Object.fromEntries(
    REQUIRED_WEB_COMPANIONS.map((name) => [name, { sha256: ios }]),
  );
  const packageLink = "tv.tngo.app@" + inputs().app.version;
  const manifest = { commitSha: sha, targets, webCompanions, packageLink };
  const { createHash } = await import("node:crypto");
  const provenance = {
    manifest,
    rebuiltTargets: targets,
    webCompanions,
    packageLink,
    signature: {
      verified: true,
      keyId: "fixture",
      signedSha256: createHash("sha256").update(JSON.stringify(manifest)).digest("hex"),
    },
  };
  const data = {
    provenance,
    expectedAndroidSha256: android,
    expectedIosSha256: ios,
    androidSummary: scan("android", android),
    iosSummary: scan("ios", ios),
  };
  assert.equal(mobileProof(sha, data, "android", android).passed, true);
  assert.throws(() => mobileProof(sha, data, "ios", android));
  assert.throws(() => mobileProof("d".repeat(40), data, "ios", ios));
  assert.throws(() => mobileProof(sha, { ...data, iosSummary: null }, "android", android));
  assert.throws(() => mobileProof(sha, { ...data, provenance: {} }, "android", android));
  assert.match(
    readFileSync(".github/workflows/mobile-release.yml", "utf8"),
    /launch-cutover-check\.mjs --mobile-proof/,
  );
});
