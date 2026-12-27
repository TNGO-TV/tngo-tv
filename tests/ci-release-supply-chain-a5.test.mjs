import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml");
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// ---------------------------------------------------------------------------
// 04/R1 & 02/W24 — D1 migration gate & non-additive rollback classification
// ---------------------------------------------------------------------------
test("04/R1 & 02/W24: D1 release gate verifies dated env proof, blocks pre-0250 & broken mirror, classifies 0247/0248", async () => {
  const gate = await import("../scripts/security/d1-release-gate.mjs");
  assert.equal(typeof gate.classifyMigrationKind, "function");
  assert.equal(typeof gate.verifyD1MigrationGate, "function");
  assert.equal(typeof gate.verifyStagedRollbackBoundary, "function");

  // 0247 and 0248 are classified as non-additive / rebuilds, whereas pure CREATE TABLE IF NOT EXISTS is additive.
  const sql0247 = read("drizzle/0247_zero_pii_operational_guard.sql");
  const sql0248 = read("drizzle/0248_trigger_billing_identity.sql");
  assert.equal(gate.classifyMigrationKind(sql0247), "destructive_or_rebuild");
  assert.equal(gate.classifyMigrationKind(sql0248), "destructive_or_rebuild");
  assert.equal(
    gate.classifyMigrationKind("CREATE TABLE IF NOT EXISTS demo (id TEXT PRIMARY KEY);"),
    "additive",
  );

  // Known broken mirror commit MUST be rejected even with synthetic green primary status.
  assert.throws(
    () =>
      gate.verifyD1MigrationGate({
        targetSha: "8b261be027782bacabe3e33e7174be65b44f6260",
        environment: "production",
        proof: {
          commitSha: "8b261be027782bacabe3e33e7174be65b44f6260",
          environment: "production",
          appliedAt: "2026-12-27T00:00:00.000Z",
          latestMigration: "0256_scale_progress_and_captions",
          integrityOk: true,
          foreignKeysOk: true,
          rollbackControlsVerified: true,
          storageContinuityVerified: true,
        },
        now: Date.parse("2026-12-27T01:00:00.000Z"),
      }),
    /BROKEN_MIRROR|REJECTED_COMMIT/,
  );

  // Pre-0250 migration proof blocks promotion.
  assert.throws(
    () =>
      gate.verifyD1MigrationGate({
        targetSha: "a".repeat(40),
        environment: "production",
        proof: {
          commitSha: "a".repeat(40),
          environment: "production",
          appliedAt: "2026-12-27T00:00:00.000Z",
          latestMigration: "0249_pre_mls",
          integrityOk: true,
          foreignKeysOk: true,
          rollbackControlsVerified: true,
          storageContinuityVerified: true,
        },
        now: Date.parse("2026-12-27T01:00:00.000Z"),
      }),
    /PRE_0250|MIGRATION_LAG/,
  );

  // Missing proof or wrong environment fails closed.
  assert.throws(
    () =>
      gate.verifyD1MigrationGate({
        targetSha: "a".repeat(40),
        environment: "production",
        proof: null,
        now: Date.parse("2026-12-27T01:00:00.000Z"),
      }),
    /MIGRATION_PROOF_REQUIRED/,
  );

  // Valid current proof passes.
  const valid = gate.verifyD1MigrationGate({
    targetSha: "a".repeat(40),
    environment: "production",
    proof: {
      commitSha: "a".repeat(40),
      environment: "production",
      appliedAt: "2026-12-27T00:00:00.000Z",
      latestMigration: "0256_scale_progress_and_captions",
      integrityOk: true,
      foreignKeysOk: true,
      rollbackControlsVerified: true,
      storageContinuityVerified: true,
    },
    now: Date.parse("2026-12-27T01:00:00.000Z"),
  });
  assert.equal(valid.passed, true);

  // Staged rollback boundary check around blank contacts: never reconstructs erased contacts.
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE invitations (id TEXT PRIMARY KEY, email TEXT NOT NULL DEFAULT '');
    INSERT INTO invitations(id, email) VALUES ('inv_1', '');
  `);
  const boundary = gate.verifyStagedRollbackBoundary(db, {
    table: "invitations",
    blankColumns: ["email"],
  });
  assert.equal(boundary.integrityOk, true);
  assert.equal(boundary.foreignKeysOk, true);
  assert.equal(boundary.erasedContactsRemainBlank, true);
  db.close();

  // CLOUDFLARE-DEPLOY.md documents main, Trigger, D1 migration gate, and non-additive rollback stop point.
  const deployDoc = read("docs/handoff/CLOUDFLARE-DEPLOY.md");
  assert.match(deployDoc, /scripts\/security\/d1-release-gate\.mjs/);
  assert.match(deployDoc, /0247/);
  assert.match(deployDoc, /0248/);
  assert.match(deployDoc, /Reverting.*code does not revert.*storage/i);
  assert.match(deployDoc, /main/);
});

// ---------------------------------------------------------------------------
// 04/R3 — Release promotion classification & history divergence handling
// ---------------------------------------------------------------------------
test("04/R3: release promotion classifies unchanged, superseded, promoted, diverged, and compatibility rejection", async () => {
  const promo = await import("../scripts/security/promote-release.mjs");
  const base = "1".repeat(40);
  const next = "2".repeat(40);

  assert.deepEqual(
    promo.classifyPromotion({
      currentSha: base,
      candidateSha: base,
      currentIsAncestorOfCandidate: true,
      candidateIsAncestorOfCurrent: true,
      compatibilityPassed: true,
    }),
    {
      action: "noop",
      status: "unchanged",
      before: base,
      candidate: base,
      final: base,
      exitCode: 0,
    },
  );

  assert.deepEqual(
    promo.classifyPromotion({
      currentSha: base,
      candidateSha: next,
      currentIsAncestorOfCandidate: true,
      candidateIsAncestorOfCurrent: false,
      compatibilityPassed: true,
    }),
    { action: "push", status: "promoted", before: base, candidate: next, final: next, exitCode: 0 },
  );

  assert.deepEqual(
    promo.classifyPromotion({
      currentSha: next,
      candidateSha: base,
      currentIsAncestorOfCandidate: false,
      candidateIsAncestorOfCurrent: true,
      compatibilityPassed: true,
    }),
    {
      action: "noop",
      status: "superseded",
      before: next,
      candidate: base,
      final: next,
      exitCode: 0,
    },
  );

  // Diverged history MUST fail closed (non-zero exit, never silent green).
  const diverged = promo.classifyPromotion({
    currentSha: base,
    candidateSha: next,
    currentIsAncestorOfCandidate: false,
    candidateIsAncestorOfCurrent: false,
    compatibilityPassed: true,
  });
  assert.equal(diverged.status, "diverged");
  assert.equal(diverged.action, "reject");
  assert.notEqual(diverged.exitCode, 0);

  // Failing compatibility check MUST reject with zero routing.
  const rejected = promo.classifyPromotion({
    currentSha: base,
    candidateSha: next,
    currentIsAncestorOfCandidate: true,
    candidateIsAncestorOfCurrent: false,
    compatibilityPassed: false,
  });
  assert.equal(rejected.status, "compatibility_rejected");
  assert.equal(rejected.action, "reject");
  assert.equal(rejected.final, base);
  assert.notEqual(rejected.exitCode, 0);

  // verify.yml promote job must not swallow fetch errors with `|| true` and must invoke promote-release.mjs.
  const verifySrc = read(".github/workflows/verify.yml");
  assert.doesNotMatch(verifySrc, /git fetch --depth=200 origin release\/tngo-tv \|\| true/);
  assert.match(verifySrc, /scripts\/security\/promote-release\.mjs/);
});

// ---------------------------------------------------------------------------
// 03/M17 & 04/R4 — Native MobSF + iOS assurance & passive web evidence binding
// ---------------------------------------------------------------------------
test("03/M17 & 04/R4: mobile release assurance enforces exact candidate digests, pinned scanner, iOS proof & local passive web evidence", async () => {
  const mobsf = await import("../scripts/security/mobsf-release-gate.mjs");
  const zap = await import("../scripts/security/zap-passive-summary.mjs");
  assert.equal(typeof mobsf.verifyMobileReleaseAssurance, "function");
  assert.equal(typeof zap.verifyPassiveWebEvidence, "function");

  const now = Date.parse("2026-12-27T12:00:00.000Z");
  const androidSha = "a".repeat(64);
  const iosSha = "b".repeat(64);
  const validArgs = {
    androidSummary: {
      passed: true,
      score: 92,
      high: 0,
      artifactSha256: androidSha,
      platform: "android",
      abis: ["arm64-v8a", "x86_64"],
      scannerImage: "opensecurity/mobile-security-framework-mobsf@sha256:" + "c".repeat(64),
      assessedAt: "2026-12-27T10:00:00.000Z",
    },
    iosSummary: {
      passed: true,
      score: 91,
      high: 0,
      artifactSha256: iosSha,
      platform: "ios",
      scannerImage: "opensecurity/mobile-security-framework-mobsf@sha256:" + "c".repeat(64),
      assessedAt: "2026-12-27T10:00:00.000Z",
    },
    expectedAndroidSha256: androidSha,
    expectedIosSha256: iosSha,
    maxAgeDays: 7,
    now,
  };

  assert.equal(mobsf.verifyMobileReleaseAssurance(validArgs).passed, true);

  // Wrong digest, missing iOS proof, score < 85, high > 0, or stale evidence MUST fail closed.
  assert.throws(() =>
    mobsf.verifyMobileReleaseAssurance({ ...validArgs, expectedAndroidSha256: "f".repeat(64) }),
  );
  assert.throws(() => mobsf.verifyMobileReleaseAssurance({ ...validArgs, iosSummary: null }));
  assert.throws(() =>
    mobsf.verifyMobileReleaseAssurance({
      ...validArgs,
      androidSummary: { ...validArgs.androidSummary, score: 84 },
    }),
  );
  assert.throws(() =>
    mobsf.verifyMobileReleaseAssurance({
      ...validArgs,
      androidSummary: { ...validArgs.androidSummary, assessedAt: "2026-12-01T00:00:00.000Z" },
    }),
  );

  // mobsf-scan.sh must pin an explicit image digest (never floating :latest).
  const mobsfSh = read("scripts/security/mobsf-scan.sh");
  assert.doesNotMatch(mobsfSh, /mobile-security-framework-mobsf:latest/);
  assert.match(mobsfSh, /@sha256:[a-f0-9]{64}/);

  // Passive web evidence check rejects skipped, wrong-commit, non-local, or failing summaries.
  const commit = "d".repeat(40);
  const okZap = zap.verifyPassiveWebEvidence({
    summary: {
      passed: true,
      high: 0,
      medium: 0,
      target: "local_build",
      scannerExitCode: 0,
      commitSha: commit,
      assessedAt: "2026-12-27T11:00:00.000Z",
    },
    expectedCommit: commit,
    maxAgeHours: 24,
    now,
  });
  assert.equal(okZap.passed, true);
  assert.throws(() =>
    zap.verifyPassiveWebEvidence({
      summary: {
        passed: true,
        high: 0,
        medium: 0,
        target: "public_origin",
        scannerExitCode: 0,
        commitSha: commit,
        assessedAt: "2026-12-27T11:00:00.000Z",
      },
      expectedCommit: commit,
      maxAgeHours: 24,
      now,
    }),
  );
});

// ---------------------------------------------------------------------------
// 04/B1 — 7-target source-to-binary provenance matrix & comparison
// ---------------------------------------------------------------------------
test("04/B1: source-to-binary provenance gate enforces all 7 targets, 3 web companions, Apple device/sim split & signature", async () => {
  const prov = await import("../scripts/security/binary-provenance-gate.mjs");
  assert.equal(prov.REQUIRED_TARGETS.length, 7);
  assert.equal(prov.REQUIRED_WEB_COMPANIONS.length, 3);
  assert.ok(prov.REQUIRED_TARGETS.includes("ios-arm64-device"));
  assert.ok(prov.REQUIRED_TARGETS.includes("ios-arm64-simulator"));
  assert.ok(prov.REQUIRED_TARGETS.includes("ios-x86_64-simulator"));

  const targets = Object.fromEntries(
    prov.REQUIRED_TARGETS.map((name, i) => [
      name,
      {
        sha256: String(i + 1).repeat(64),
        bindingsSha256: "a".repeat(64),
        descriptorSha256: "b".repeat(64),
      },
    ]),
  );
  const companions = Object.fromEntries(
    prov.REQUIRED_WEB_COMPANIONS.map((name, i) => [name, { sha256: String(i + 7).repeat(64) }]),
  );
  const manifest = {
    commitSha: "e".repeat(40),
    packageLink: "tv.tngo.app@1.0.0",
    targets,
    webCompanions: companions,
  };
  const signature = { keyId: "release-key-1", signedSha256: "f".repeat(64), verified: true };

  assert.equal(
    prov.verifySourceToBinaryProvenance({
      manifest,
      rebuiltTargets: structuredClone(targets),
      webCompanions: structuredClone(companions),
      packageLink: "tv.tngo.app@1.0.0",
      signature,
    }).passed,
    true,
  );

  // Missing target, differing bytes, or missing signature fails closed.
  const missingTarget = structuredClone(targets);
  delete missingTarget["ios-arm64-device"];
  assert.throws(() =>
    prov.verifySourceToBinaryProvenance({
      manifest,
      rebuiltTargets: missingTarget,
      webCompanions: structuredClone(companions),
      packageLink: "tv.tngo.app@1.0.0",
      signature,
    }),
  );

  const alteredTarget = structuredClone(targets);
  alteredTarget["android-arm64-v8a"].sha256 = "0".repeat(64);
  assert.throws(() =>
    prov.verifySourceToBinaryProvenance({
      manifest,
      rebuiltTargets: alteredTarget,
      webCompanions: structuredClone(companions),
      packageLink: "tv.tngo.app@1.0.0",
      signature,
    }),
  );

  assert.throws(() =>
    prov.verifySourceToBinaryProvenance({
      manifest,
      rebuiltTargets: structuredClone(targets),
      webCompanions: structuredClone(companions),
      packageLink: "tv.tngo.app@1.0.0",
      signature: { ...signature, verified: false },
    }),
  );
});

// ---------------------------------------------------------------------------
// 03/M24 & 04/B2 — Multi-lock dependency & supply-chain governance
// ---------------------------------------------------------------------------
test("03/M24 & 04/B2: dependency gate governs root npm, mobile npm, Cargo, H5P, install hooks & expiring dispositions", async () => {
  const dep = await import("../scripts/security/dependency-gate.mjs");
  const dispositions = JSON.parse(read("docs/security/dependency-dispositions.json"));
  const result = dep.auditLockfileGovernance({
    rootLockPath: "package-lock.json",
    mobileLockPath: "mobile/package-lock.json",
    cargoLockPath: "crypto/chat-core/Cargo.lock",
    dispositions,
    now: Date.parse("2026-12-27T12:00:00.000Z"),
  });
  assert.equal(result.passed, true);
  assert.ok(result.locksChecked.includes("package-lock.json"));
  assert.ok(result.locksChecked.includes("mobile/package-lock.json"));
  assert.ok(result.locksChecked.includes("crypto/chat-core/Cargo.lock"));
  assert.equal(result.h5pVerified, true);

  // Expired disposition MUST fail closed.
  const expired = structuredClone(dispositions);
  expired.entries[0].expiresAt = "2026-01-01T00:00:00.000Z";
  assert.throws(
    () =>
      dep.auditLockfileGovernance({
        rootLockPath: "package-lock.json",
        mobileLockPath: "mobile/package-lock.json",
        cargoLockPath: "crypto/chat-core/Cargo.lock",
        dispositions: expired,
        now: Date.parse("2026-12-27T12:00:00.000Z"),
      }),
    /EXPIRED_DISPOSITION/,
  );

  // verify.yml security job runs dependency-gate.mjs alongside root & mobile audits.
  const verifySrc = read(".github/workflows/verify.yml");
  assert.match(verifySrc, /scripts\/security\/dependency-gate\.mjs/);
  assert.match(verifySrc, /npm --prefix mobile audit/);
});

// ---------------------------------------------------------------------------
// 04/R5 — CI security pinning, containment & zero raw temp leakage
// ---------------------------------------------------------------------------
test("04/R5: release workflows pin GitHub Actions to commit SHAs, pin Maestro & runners, and isolate ZAP", () => {
  for (const wfPath of [
    ".github/workflows/verify.yml",
    ".github/workflows/release-security-audit.yml",
    ".github/workflows/app-journeys.yml",
    ".github/workflows/d1-backup.yml",
  ]) {
    const src = read(wfPath);
    const parsed = yaml.load(src);
    assert.ok(parsed && typeof parsed === "object", wfPath);
    // Every `uses:` must be pinned to a 40-char commit SHA (no floating @v4 or @v1 tags).
    for (const match of src.matchAll(/uses:\s*([^\s#]+)/g)) {
      const ref = match[1];
      assert.match(ref, /@[a-f0-9]{40}$/, `${wfPath} has unpinned action: ${ref}`);
    }
    assert.doesNotMatch(src, /runs-on:\s*ubuntu-latest\b/, `${wfPath} must pin ubuntu-24.04`);
  }

  // app-journeys.yml pins Maestro version + sha256 instead of floating /releases/latest/.
  const journeysSrc = read(".github/workflows/app-journeys.yml");
  assert.doesNotMatch(journeysSrc, /maestro\/releases\/latest\/download/);
  assert.match(journeysSrc, /sha256sum -c|shasum -a 256 -c/);

  // owasp-zap-api-scan.sh drops Linux capabilities & cleans up temp data on exit.
  const zapSh = read("scripts/security/owasp-zap-api-scan.sh");
  assert.match(zapSh, /--cap-drop=ALL/);
  assert.match(zapSh, /--network none/);
  assert.match(zapSh, /trap cleanup EXIT/);
});

// ---------------------------------------------------------------------------
// 04/R6 — D1 backup capacity pre-estimation before materialization & privacy reconciliation
// ---------------------------------------------------------------------------
test("04/R6: D1 backup refuses over-60MiB database BEFORE reading table rows and reconciles erasures", async () => {
  const worker = await import("../ops/d1-backup/worker.mjs");
  assert.equal(typeof worker.reconcileBackupPrivacy, "function");

  let batchCalls = 0;
  const mockDb = {
    prepare: (sql) => sql,
    batch: async (stmts) => {
      batchCalls += 1;
      if (batchCalls === 1) {
        return stmts.map((sql) => {
          if (sql.includes("sqlite_schema") && sql.includes("pragma_table_info")) {
            return {
              results: [{ table: "items", column: "id" }],
              meta: { size_after: 61 * 1024 * 1024 },
            };
          }
          if (sql.includes("PRAGMA page_count")) {
            return { results: [{ page_count: 16000 }], meta: { size_after: 61 * 1024 * 1024 } };
          }
          if (sql.includes("PRAGMA page_size")) {
            return { results: [{ page_size: 4096 }], meta: { size_after: 61 * 1024 * 1024 } };
          }
          return {
            results: [{ type: "table", name: "items", sql: "CREATE TABLE items (id TEXT)" }],
            meta: { size_after: 61 * 1024 * 1024 },
          };
        });
      }
      throw new Error("MUST NOT MATERIALIZE TABLE ROWS PAST 60 MIB GUARD");
    },
  };

  await assert.rejects(() => worker.copySql(mockDb), /DATABASE_TOO_LARGE/);
  assert.equal(batchCalls, 1, "must refuse on capacity pre-check before reading table rows");

  // Privacy reconciliation separates relay generations and reapplies erasures/revocations.
  const reconciled = worker.reconcileBackupPrivacy({
    accounts: ["trigger:keep_1", "trigger:erased_1"],
    sessions: ["sess_keep", "sess_revoked"],
    erasedAccountIds: ["trigger:erased_1"],
    revokedSessionIds: ["sess_revoked"],
    deletionHorizonIso: "2026-12-27T00:00:00.000Z",
  });
  assert.deepEqual(reconciled.remainingAccounts, ["trigger:keep_1"]);
  assert.deepEqual(reconciled.remainingSessions, ["sess_keep"]);
  assert.equal(reconciled.reappliedErasures, 1);
  assert.equal(reconciled.reappliedRevocations, 1);
});

// ---------------------------------------------------------------------------
// 04/R7 — Mobile E2E synthetic chat service confinement
// ---------------------------------------------------------------------------
test("04/R7: mobile E2E chat service confines bind host to loopback/runner and rejects broad interfaces or prod identity", async () => {
  const { resolveChatServiceConfig } = await import("../mobile/e2e/chat-service-config.mjs");

  // Default binds strictly to 127.0.0.1.
  const def = resolveChatServiceConfig({ port: "8443" });
  assert.equal(def.host, "127.0.0.1");
  assert.equal(def.port, 8443);

  // Broad interfaces (0.0.0.0, ::, *) or public IPs are rejected.
  for (const badHost of ["0.0.0.0", "::", "*", "8.8.8.8", "1.1.1.1"]) {
    assert.throws(
      () => resolveChatServiceConfig({ port: "8443", bindHost: badHost }),
      /CONFINEMENT_REJECTED/,
    );
  }

  // Documented emulator-only runner mode accepts explicit RFC1918 runner IP only.
  const emu = resolveChatServiceConfig({
    port: "8443",
    bindHost: "10.1.0.5",
    emulatorRunner: true,
  });
  assert.equal(emu.host, "10.1.0.5");

  // Production identity or external destination is rejected.
  assert.throws(
    () =>
      resolveChatServiceConfig({
        port: "8443",
        identity: "trigger:real_prod_user",
      }),
    /PRODUCTION_IDENTITY_REJECTED/,
  );

  // chat-service.mjs uses resolveChatServiceConfig and never hardcodes .listen(Number(port), "0.0.0.0")!
  const serviceSrc = read("mobile/e2e/chat-service.mjs");
  assert.doesNotMatch(serviceSrc, /\.listen\([^)]*["']0\.0\.0\.0["']/);
  assert.match(serviceSrc, /resolveChatServiceConfig/);
});

// ---------------------------------------------------------------------------
// 02/W16 & 02/W17 — Release/runtime docs alignment & mandatory FFmpeg CI gate
// ---------------------------------------------------------------------------
test("02/W16 & 02/W17: README/cloud-verify align main + Node 22.23.4 + Trigger and drive-video-link enforces FFmpeg in CI", async () => {
  const readme = read("README.md");
  assert.match(readme, /`main`/);
  assert.match(readme, /`release\/tngo-tv`/);
  assert.match(readme, /22\.23\.4/);
  assert.match(readme, /Trigger/);
  assert.doesNotMatch(readme, /Open a slice PR against `claude\/integrate-lanes-20261009`/);

  const cloudVerify = await import("../scripts/cloud-verify.mjs");
  assert.equal(typeof cloudVerify.assertSupportedNodeVersion, "function");
  assert.throws(() => cloudVerify.assertSupportedNodeVersion("22.13.0"), /22\.23\.4/);
  assert.throws(() => cloudVerify.assertSupportedNodeVersion("22.23.3"), /22\.23\.4/);
  assert.doesNotThrow(() => cloudVerify.assertSupportedNodeVersion("22.23.4"));

  // drive-video-link.test.mjs tests both MP4 and WebM and fails closed when TNGO_REQUIRE_FFMPEG=1.
  const mediaTest = read("tests/drive-video-link.test.mjs");
  assert.match(mediaTest, /TNGO_REQUIRE_FFMPEG/);
  assert.match(mediaTest, /webm/i);

  // verify.yml sets TNGO_REQUIRE_FFMPEG="1" in the tests job.
  const verifySrc = read(".github/workflows/verify.yml");
  assert.match(verifySrc, /TNGO_REQUIRE_FFMPEG:\s*"1"/);
});
