import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createTestRuntimeGuard, ATTEST_PATH } from "../lib/domain/test-runtime-guard.mjs";
import { testModeAttestation } from "../lib/domain/test-mode-attestation.mjs";
import { TEST, toTestConfig } from "../scripts/cloudflare-test-config.mjs";
import { bootstrapClosureDiagnostic, prepareArtifacts, preserveExistingBindings, validateReceipt, attestRuntime, staleReceiptFields, deployTestCandidate, awaitCurrentVersion } from "../scripts/cloudflare-test-bootstrap.mjs";

const token = "existing_fixture_credential_only";
const safe = { TNGO_ENVIRONMENT: "test", TNGO_CLERK_ENABLED: "false", STRIPE_TEST_CHECKOUT_ENABLED: "false" };
const identity = { account: "a".repeat(32), sha: "b".repeat(40), buildId: "c".repeat(64), origin: "https://tngo-tv-test.fixture.workers.dev", phase: "bootstrap", databaseId: TEST.d1.database_id };
const nonce = "d".repeat(64), now = 1800000000000;
const version = "11111111-1111-4111-8111-111111111111";
const settings = () => ({ bindings: [
  { name: "DB", type: "d1", id: TEST.d1.database_id }, { name: "BUCKET", type: "r2_bucket", bucket_name: TEST.r2.bucket_name },
  { name: "TNGO_ENVIRONMENT", type: "secret_text" },
] });
const envelope = result => Response.json({ success: true, result });
const request = (path = ATTEST_PATH, changes = {}) => new Request(identity.origin + path, { headers: { authorization: `Bearer ${token}`, "x-tngo-attestation-nonce": nonce }, ...changes });

test("existing image/assets/version bindings are retained without copying hidden values or adding authority", () => {
  const config = toTestConfig({ assets: { directory: "client" } }, { preserveSettings: true });
  const retained = preserveExistingBindings(config, [...settings().bindings, { type: "images", name: "IMAGES" }, { type: "assets", name: "ASSETS" }, { type: "version_metadata", name: "VERSION" }]);
  assert.deepEqual(retained.images, { binding: "IMAGES" });
  assert.deepEqual(retained.assets, { directory: "client", binding: "ASSETS" });
  assert.deepEqual(retained.version_metadata, { binding: "VERSION" });
  assert.deepEqual(retained.vars, {}); assert.equal(config.images, undefined);
  assert.throws(() => preserveExistingBindings(config, [...settings().bindings, { type: "service", name: "OTHER_SERVICE" }]), /TEST_UNREVIEWED_BINDING/);
  assert.throws(() => preserveExistingBindings({ ...config, images: { binding: "NEW" } }, settings().bindings), /TEST_BINDINGS_NOT_PRESERVED/);
});

test("bootstrap never imports application code or runs fetch/scheduled work, even with safe modes", async () => {
  let loads = 0;
  const guard = createTestRuntimeGuard({ identity, loadApp: () => { loads++; throw Error("must stay closed"); } });
  for (const env of [safe, {}, { ...safe, STRIPE_TEST_SECRET_KEY: "sk_live_fixture" }]) {
    for (const path of ["/", "/assets/site.css", "/api/social/me"]) assert.equal((await guard.fetch(new Request(identity.origin + path), env, {})).status, 503);
    await guard.scheduled({}, env, {});
  }
  assert.equal(loads, 0);
});

test("active runtime checks modes before loading application or scheduled handlers on every invocation", async () => {
  const calls = [];
  const guard = createTestRuntimeGuard({ identity: { ...identity, phase: "active" }, loadApp: async () => {
    calls.push("load"); return { default: { fetch: () => { calls.push("fetch"); return new Response("app"); }, scheduled: () => calls.push("scheduled") } };
  } });
  assert.equal((await guard.fetch(new Request(identity.origin), safe, {})).status, 200);
  await guard.scheduled({}, safe, {});
  assert.deepEqual(calls, ["load", "fetch", "load", "scheduled"]);
  for (const env of [{}, { ...safe, TNGO_ENVIRONMENT: "live" }, { ...safe, CLERK_SECRET_KEY: "sk_live_fixture" }]) {
    assert.equal((await guard.fetch(new Request(identity.origin), env, {})).status, 503);
    await guard.scheduled({}, env, {});
  }
  assert.equal(calls.length, 4);
});

test("attestation uses only a pinned authenticated GET and returns no credential or settings", async () => {
  const calls = [];
  const guard = createTestRuntimeGuard({ identity, now: () => now, loadApp: () => { throw Error("app forbidden"); }, fetchImpl: async (url, options) => {
    calls.push(url); assert.equal(options.method, "GET"); assert.equal(options.redirect, "manual");
    assert.equal(options.headers.Authorization, `Bearer ${token}`); return envelope(settings());
  } });
  const response = await guard.fetch(request(), safe, {});
  assert.equal(response.status, 200); assert.equal(response.headers.get("cache-control"), "private, no-store");
  const receipt = await response.json(); validateReceipt(receipt, { ...identity, nonce }, now);
  assert.doesNotMatch(JSON.stringify(receipt), /credential|CLERK_|STRIPE_|database|account|Bearer/);
  assert.deepEqual(calls, [`https://api.cloudflare.com/client/v4/accounts/${identity.account}/workers/scripts/tngo-tv-test/settings`]);
  const unsafe = await (await guard.fetch(request(), { ...safe, STRIPE_TEST_SECRET_KEY: "sk_live_fixture" }, {})).json();
  assert.equal(unsafe.safe, false); assert.equal(unsafe.stripeTestOnly, false);
});

test("missing authority, wrong host/method and malformed challenges fail before control-plane requests", async () => {
  let calls = 0;
  const guard = createTestRuntimeGuard({ identity, loadApp: () => { throw Error(); }, fetchImpl: () => { calls++; throw Error(); } });
  for (const req of [request(ATTEST_PATH, { headers: {} }), request(ATTEST_PATH, { method: "POST" }), request(ATTEST_PATH + "?x=1"), new Request("https://tngo.tv" + ATTEST_PATH), request(ATTEST_PATH, { headers: { authorization: `Bearer ${token}`, "x-tngo-attestation-nonce": "stale" } })]) {
    assert.ok([403, 404].includes((await guard.fetch(req, safe, {})).status));
  }
  assert.equal(calls, 0);
});

test("denied, malformed and foreign-storage authentication fails once without leaking response/error", async () => {
  for (const response of [new Response("private credential error", { status: 403 }), envelope({ bindings: [] }), envelope({ bindings: [...settings().bindings, { name: "DB", type: "d1", id: "other" }] }), new Response("private invalid JSON")]) {
    let calls = 0;
    const guard = createTestRuntimeGuard({ identity, loadApp: () => { throw Error(); }, fetchImpl: () => { calls++; return response; } });
    const result = await guard.fetch(request(), safe, {});
    assert.equal(result.status, 403); assert.equal(await result.text(), ""); assert.equal(calls, 1);
  }
});

test("denial diagnostics identify only fixed stages without weakening authentication or exposing provider details", async () => {
  const cases = [
    ["control_plane_unavailable", () => { throw Error("private provider detail"); }],
    ["control_plane_rejected", () => new Response("private credential detail", { status: 403 })],
    ["metadata_invalid", () => new Response("private malformed body")],
    ["metadata_invalid", () => envelope({ bindings: [null] })],
    ["storage_mismatch", () => envelope({ bindings: [] })],
  ];
  for (const [stage, fetchImpl] of cases) {
    let calls = 0, loads = 0;
    const guard = createTestRuntimeGuard({ identity, loadApp: () => { loads++; }, fetchImpl: () => { calls++; return fetchImpl(); } });
    const result = await guard.fetch(request(), safe, {});
    assert.equal(result.status, 403); assert.equal(await result.text(), "");
    assert.equal(result.headers.get("x-tngo-attestation-failure"), stage);
    assert.equal(calls, 1); assert.equal(loads, 0);
    assert.doesNotMatch(JSON.stringify([...result.headers]), /credential|provider detail|Bearer/);
  }
  let calls = 0;
  const guard = createTestRuntimeGuard({ identity, loadApp: () => { throw Error(); }, fetchImpl: () => { calls++; throw Error(); } });
  const result = await guard.fetch(request(ATTEST_PATH, { headers: {} }), safe, {});
  assert.equal(result.status, 403); assert.equal(result.headers.get("x-tngo-attestation-failure"), "challenge_rejected");
  assert.equal(calls, 0);
});

test("client redacts arbitrary denial headers and bodies and never treats a diagnostic as authorization or retries it", async () => {
  for (const [status, stage] of [[401, null], [403, "private credential detail"], [403, "control_plane_rejected"], [403, "safe"]]) {
    const calls = [];
    const fetchImpl = async url => {
      calls.push(url);
      if (url.endsWith("/settings")) return envelope(settings());
      if (url.endsWith("/deployments")) return envelope({ deployments: [{ versions: [{ version_id: version, percentage: 100 }] }] });
      return new Response("private provider body", { status, headers: stage ? { "x-tngo-attestation-failure": stage } : {} });
    };
    await assert.rejects(attestRuntime({ identity, versionId: version, token, fetchImpl, now: () => now, nonce }), error => {
      assert.equal(error.code, "TEST_ATTESTATION_ACCESS_DENIED");
      assert.deepEqual(error.attestationDiagnostic, { httpStatus: status, stage: stage === "control_plane_rejected" ? stage : "unclassified" });
      assert.doesNotMatch(JSON.stringify(error), /private|provider body/);
      return true;
    });
    assert.equal(calls.length, 3); assert.equal(calls.filter(url => url.endsWith(ATTEST_PATH)).length, 1);
  }
});

test("receipts reject replay, changed build/candidate/phase, stale timestamps, unsafe modes and extra data", () => {
  const receipt = { ...testModeAttestation(safe), ...Object.fromEntries(["sha", "buildId", "phase"].map(k => [k, identity[k]])), nonce, issuedAt: now };
  validateReceipt(receipt, { ...identity, nonce }, now);
  for (const mutation of [{ nonce: "e".repeat(64) }, { sha: "f".repeat(40) }, { buildId: "0".repeat(64) }, { phase: "active" }, { issuedAt: now - 30001 }, { issuedAt: now + 30001 }, { safe: false }, { stripeTestOnly: false }, { credential: token }, { issuedAt: String(now) }])
    assert.throws(() => validateReceipt({ ...receipt, ...mutation }, { ...identity, nonce }, now), /TEST_/);
  assert.throws(() => validateReceipt({ ...receipt, safe: false, stripeTestOnly: false }, { ...identity, nonce }, now), error => {
    assert.deepEqual(error.modeChecks, { safe: false, environmentTest: true, clerkTestOnly: true, stripeTestOnly: false, academyTestOnly: true });
    return true;
  });
  assert.throws(() => validateReceipt({ ...receipt, stripeTestOnly: token }, { ...identity, nonce }, now), /TEST_RECEIPT_INVALID/);
});

test("runtime receipt is bound to the sole current version before and after the challenge", async () => {
  for (const changeVersion of [false, true]) {
    const calls = []; let deployments = 0;
    const fetchImpl = async (url, options) => {
      calls.push(url); assert.equal(options.redirect, "error");
      if (url.endsWith("/settings")) return envelope(settings());
      if (url.endsWith("/deployments")) return envelope({ deployments: [{ versions: [{ version_id: ++deployments === 2 && changeVersion ? "22222222-2222-4222-8222-222222222222" : version, percentage: 100 }] }] });
      assert.equal(options.headers.Authorization, `Bearer ${token}`);
      return Response.json({ ...testModeAttestation(safe), nonce, sha: identity.sha, buildId: identity.buildId, phase: identity.phase, issuedAt: now });
    };
    const run = attestRuntime({ identity, versionId: version, token, fetchImpl, now: () => now, nonce });
    if (changeVersion) await assert.rejects(run, /TEST_VERSION_MISMATCH/); else await run;
    assert.equal(calls.filter(x => x.endsWith(ATTEST_PATH)).length, 1);
  }
});

test("generated bootstrap intercepts assets and keeps application module unloaded; final artifact retains guard", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tngo-bootstrap-artifact-"));
  const marker = "__bootstrap_app_" + crypto.randomUUID().replaceAll("-", "");
  try {
    await mkdir(join(dir, "client")); await writeFile(join(dir, "client", "site.css"), "body{}");
    await writeFile(join(dir, "index.mjs"), `globalThis.${marker}=(globalThis.${marker}||0)+1;export default {fetch(){return new Response('app')},scheduled(){}};`);
    const config = toTestConfig({ main: "index.mjs", no_bundle: true, assets: { directory: "client" } }, { preserveSettings: true });
    const configPath = join(dir, "wrangler.json"); await writeFile(configPath, JSON.stringify(config));
    const artifacts = await prepareArtifacts(configPath, identity);
    for (const phase of ["bootstrap", "active"]) {
      const generated = JSON.parse(await readFile(artifacts[phase].config));
      assert.deepEqual(generated.assets.run_worker_first, phase === "bootstrap" ? true : [ATTEST_PATH]);
      assert.equal(generated.assets.binding, undefined); // Preserve bindings; active assets retain normal asset-first routing.
      assert.deepEqual(generated.vars, {}); assert.equal(generated.keep_vars, true);
      assert.equal(generated.d1_databases[0].database_id, TEST.d1.database_id);
      const source = await readFile(join(dir, generated.main), "utf8"); assert.doesNotMatch(source, new RegExp(token));
      const worker = (await import(pathToFileURL(join(dir, generated.main)))).default;
      assert.equal((await worker.fetch(new Request(identity.origin), {}, {})).status, 503);
      assert.equal(globalThis[marker], undefined);
      if (phase === "bootstrap") assert.equal((await worker.fetch(new Request(identity.origin + "/site.css"), safe, {})).status, 503);
      else assert.equal((await worker.fetch(new Request(identity.origin), safe, {})).status, 200);
    }
    assert.equal(globalThis[marker], 1);
    await writeFile(join(dir, "client", "site.css"), "body{color:red}");
    const changed = await prepareArtifacts(configPath, identity);
    assert.notEqual(changed.bootstrap.identity.buildId, artifacts.bootstrap.identity.buildId);
  } finally { delete globalThis[marker]; await rm(dir, { recursive: true, force: true }); }
});

async function deploymentFixture({ failAttestation = 0, denied = false, movedAfterBootstrap = false, openAssets = false, badConfig = false, localImages = false, bootstrapDocumentStatus } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "tngo-bootstrap-order-")), configPath = join(dir, "config.json");
  const config = toTestConfig(localImages ? { images: { binding: "IMAGES" } } : {}, { preserveSettings: true }); if (badConfig) config.d1_databases[0].database_id = "wrong";
  await writeFile(configPath, JSON.stringify(config));
  const events = [], reads = []; let attestations = 0, phase = "";
  try {
    const run = deployTestCandidate({ configPath, sha: identity.sha, token,
      prepare: async () => Object.fromEntries(["bootstrap", "active"].map(p => [p, { config: p + ".json", identity: { ...identity, phase: p }, assetProbe: "/site.css" }])),
      fetchImpl: async url => {
        reads.push(url);
        if (denied) return new Response("do not expose", { status: 403 });
        if (url.endsWith("/accounts?per_page=5")) return Response.json({ success: true, result: [{ id: identity.account }], result_info: { total_count: 1 } });
        if (url.endsWith("/settings")) return envelope(settings());
        if (url.endsWith("/subdomain")) return envelope({ subdomain: "fixture" });
        if (phase === "bootstrap" && url === identity.origin + "/" && bootstrapDocumentStatus !== undefined) return new Response("", { status: bootstrapDocumentStatus });
        return new Response("", { status: phase === "bootstrap" && !(openAssets && url.endsWith(".css")) ? 503 : 200 });
      },
      runCommand: async (command, args) => {
        if (command === "git") return args[0] === "rev-parse" ? identity.sha : ((movedAfterBootstrap && phase ? "e".repeat(40) : identity.sha) + "\trefs/heads/claude/integrate-lanes-20261009");
        assert.equal(command, "npx"); events.push(args);
        if (args[1] === "deploy") { assert.equal(args.at(-1), "--keep-vars"); phase = args[3].replace(".json", ""); return "Current Version ID: " + version; }
        assert.deepEqual(args, ["wrangler", "d1", "migrations", "apply", "tngo-tv-test", "--remote", "--config", "deploy/cloudflare-test/wrangler.migrations.json"]);
        return "test migrations applied";
      },
      attest: async () => { events.push(["attest"]); if (++attestations === failAttestation) throw Object.assign(Error("TEST_RUNTIME_MODE_NOT_SAFE"), { code: "TEST_RUNTIME_MODE_NOT_SAFE" }); },
    });
    let error; try { await run; } catch (e) { error = e; }
    return { events, error, reads };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

test("orchestrator deploys closed code, attests twice, migrates test DB, reattests, then activates same candidate", async () => {
  const { events, error } = await deploymentFixture(); assert.equal(error, undefined);
  assert.deepEqual(events.map(e => e[0] === "attest" ? "attest" : e[1] === "deploy" ? e[3] : "migrations"), ["bootstrap.json", "attest", "attest", "migrations", "attest", "active.json", "attest"]);
});

test("denied metadata or wrong local storage causes no deployment and is never retried", async () => {
  for (const options of [{ denied: true }, { badConfig: true }]) {
    const { events, error } = await deploymentFixture(options); assert.match(error.message, /TEST_/); assert.deepEqual(events, []);
  }
});

test("unsafe receipt, superseded candidate or asset bypass leaves bootstrap closed without migrations", async () => {
  for (const options of [{ failAttestation: 1 }, { failAttestation: 2 }, { movedAfterBootstrap: true }, { openAssets: true }]) {
    const { events, error } = await deploymentFixture(options); assert.match(error.message, /TEST_/);
    assert.equal(events.filter(e => e[0] === "wrangler").length, 1);
    assert.equal(events.some(e => e[1] === "d1"), false);
  }
});

test("mode/version failure after migrations prevents final activation without rollback or alternative deployment", async () => {
  const { events, error } = await deploymentFixture({ failAttestation: 3 }); assert.match(error.message, /TEST_/);
  assert.equal(events.filter(e => e[1] === "deploy").length, 1);
  assert.equal(events.filter(e => e[1] === "d1").length, 1);
});


test("a local Images declaration does not provision a missing test service", async () => {
  const { events, error } = await deploymentFixture({ localImages: true });
  assert.equal(error, undefined);
  assert.deepEqual(events.map(e => e[0] === "attest" ? "attest" : e[1] === "deploy" ? e[3] : "migrations"), ["bootstrap.json", "attest", "attest", "migrations", "attest", "active.json", "attest"]);
});

test("both generated phases use only the existing Images binding, including its absence", async () => {
  const dir = await mkdtemp(join(tmpdir(), "tngo-existing-images-"));
  try {
    await mkdir(join(dir, "client"));
    await writeFile(join(dir, "client", "site.css"), "body{}");
    await writeFile(join(dir, "index.mjs"), "export default {fetch(){return new Response('fixture')}}");
    const input = { main: "index.mjs", no_bundle: true, assets: { directory: "client" }, images: { binding: "IMAGES" } };
    const config = toTestConfig(input, { preserveSettings: true });
    assert.deepEqual(input.images, { binding: "IMAGES" }, "local development input is unchanged");
    assert.deepEqual(toTestConfig(input).images, input.images, "other configuration paths are unchanged");
    const path = join(dir, "wrangler.json");
    await writeFile(path, JSON.stringify(config));
    for (const present of [false, true]) {
      const bindings = [...settings().bindings, ...(present ? [{ type: "images", name: "IMAGES" }] : [])];
      const artifacts = await prepareArtifacts(path, identity, { bindings });
      for (const phase of ["bootstrap", "active"]) {
        const generated = JSON.parse(await readFile(artifacts[phase].config));
        assert.deepEqual(generated.images, present ? { binding: "IMAGES" } : undefined);
        assert.deepEqual(generated.vars, {});
        assert.equal(generated.keep_vars, true);
        assert.deepEqual(generated.d1_databases, [TEST.d1]);
        assert.deepEqual(generated.r2_buckets, [TEST.r2]);
      }
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});


test("closure failure records only the response kind and status, without retry or migration", async () => {
  for (const status of [200, 302, 403, 404, 500]) {
    const { events, error, reads } = await deploymentFixture({ bootstrapDocumentStatus: status });
    assert.equal(error.code, "TEST_BOOTSTRAP_NOT_CLOSED");
    assert.deepEqual(error.bootstrapDiagnostic, { resource: "document", httpStatus: status });
    assert.equal(reads.filter(url => url === identity.origin + "/").length, 1);
    assert.equal(reads.some(url => url.endsWith("/site.css")), false);
    assert.equal(events.filter(event => event[0] === "wrangler").length, 1);
    assert.equal(events.some(event => event[1] === "d1"), false);
  }
  const asset = await deploymentFixture({ openAssets: true });
  assert.equal(asset.error.code, "TEST_BOOTSTRAP_NOT_CLOSED");
  assert.deepEqual(asset.error.bootstrapDiagnostic, { resource: "asset", httpStatus: 200 });
  assert.equal(asset.reads.filter(url => url.endsWith("/site.css")).length, 1);
  assert.equal(asset.events.some(event => event[1] === "d1"), false);
});


test("closure diagnostics exclude response bodies, headers, URLs and arbitrary values", () => {
  assert.deepEqual(bootstrapClosureDiagnostic({ bootstrapDiagnostic: { resource: "asset", httpStatus: 403, body: token, headers: { authorization: token }, url: identity.origin } }), { resource: "asset", httpStatus: 403 });
  for (const diagnostic of [null, {}, { resource: "other", httpStatus: 403 }, { resource: "document", httpStatus: "403" }, { resource: "asset", httpStatus: 503 }, { resource: "document", httpStatus: 0 }, { resource: "asset", httpStatus: 600 }]) {
    assert.equal(bootstrapClosureDiagnostic({ bootstrapDiagnostic: diagnostic }), null);
  }
});


test("awaitCurrentVersion polls a stale deployments list then accepts the matching 100% version", async () => {
  let reads = 0, sleeps = 0;
  const stale = { success: true, result: { deployments: [{ versions: [{ version_id: "22222222-2222-4222-8222-222222222222", percentage: 100 }] }] } };
  const fresh = { success: true, result: { deployments: [{ versions: [{ version_id: version, percentage: 100 }] }] } };
  const body = await awaitCurrentVersion(async () => (++reads < 3 ? stale : fresh), version, {
    sleep: async () => { sleeps++; }, attempts: 5, delayMs: 1,
  });
  assert.equal(body.result.deployments[0].versions[0].version_id, version);
  assert.equal(reads, 3);
  assert.equal(sleeps, 2);
});

test("awaitCurrentVersion keeps the strict mismatch and records a sanitized diagnostic", async () => {
  await assert.rejects(awaitCurrentVersion(async () => ({
    success: true, result: { deployments: [{ versions: [{ version_id: "22222222-2222-4222-8222-222222222222", percentage: 100 }] }] },
  }), version, { sleep: async () => {}, attempts: 3, delayMs: 1 }), error => {
    assert.equal(error.code, "TEST_VERSION_MISMATCH");
    assert.deepEqual(error.versionDiagnostic, {
      expectedVersionId: version,
      actualVersionId: "22222222-2222-4222-8222-222222222222",
      versionsLength: 1,
      percentage: 100,
    });
    return true;
  });
});

test("a receipt from an edge still serving the previous build is retried, bounded, and never accepted", async () => {
  const good = { ...testModeAttestation(safe), nonce, sha: identity.sha, buildId: identity.buildId, phase: identity.phase, issuedAt: now };
  const stale = { ...good, buildId: "0".repeat(64), phase: identity.phase === "active" ? "bootstrap" : "active" };
  assert.deepEqual(staleReceiptFields(stale, { ...identity, nonce }), ["buildId", "phase"]);
  assert.equal(staleReceiptFields({ ...stale, nonce: "e".repeat(64) }, { ...identity, nonce }), null);
  for (const [sequence, expectOk, attempts] of [[[stale, stale, good], true, 3], [[stale, stale, stale, stale], false, 4]]) {
    let n = 0; const sleeps = [];
    const fetchImpl = async url => {
      if (url.endsWith("/settings")) return envelope(settings());
      if (url.endsWith("/deployments")) return envelope({ deployments: [{ versions: [{ version_id: version, percentage: 100 }] }] });
      return Response.json(sequence[Math.min(n++, sequence.length - 1)]);
    };
    const run = attestRuntime({ identity, versionId: version, token, fetchImpl, now: () => now, nonce, sleep: async ms => { sleeps.push(ms); }, staleAttempts: 4, staleDelayMs: 7 });
    if (expectOk) await run;
    else await assert.rejects(run, error => { assert.equal(error.code, "TEST_RECEIPT_INVALID"); assert.deepEqual(error.staleFields, ["buildId", "phase"]); return true; });
    assert.equal(n, attempts); assert.ok(sleeps.every(ms => ms === 7));
  }
  // A wrong nonce (replay) is not treated as stale: rejected on the first answer, no retry.
  let calls = 0;
  const replay = async url => url.endsWith("/settings") ? envelope(settings()) : url.endsWith("/deployments")
    ? envelope({ deployments: [{ versions: [{ version_id: version, percentage: 100 }] }] }) : (calls++, Response.json({ ...good, nonce: "e".repeat(64) }));
  await assert.rejects(attestRuntime({ identity, versionId: version, token, fetchImpl: replay, now: () => now, nonce, sleep: async () => {} }), /TEST_RECEIPT_INVALID/);
  assert.equal(calls, 1);
});

test("test deploys accept only the integration branch or the beta batch, checked against that branch's head", async () => {
  const sha = "a".repeat(40); const asked = [];
  const runCommand = async (command, args) => { asked.push(args.join(" ")); return args[0] === "rev-parse" ? sha : "b".repeat(40) + "\trefs/heads/x"; };
  for (const candidateBranch of ["main", "production", "claude/other", "../claude/beta-batch"])
    await assert.rejects(deployTestCandidate({ configPath: "unused", sha, token, candidateBranch, runCommand }), /TEST_CANDIDATE_INVALID/);
  assert.deepEqual(asked, [], "a refused branch never reaches git or Cloudflare");
  await assert.rejects(deployTestCandidate({ configPath: "unused", sha, token, candidateBranch: "claude/beta-batch", runCommand }), /TEST_CANDIDATE_SUPERSEDED/);
  assert.ok(asked.includes("ls-remote origin refs/heads/claude/beta-batch"));
});

test("a failed deploy command is named with its output tail, never with secrets", async () => {
  const { commandDiagnostic } = await import("../scripts/cloudflare-test-bootstrap.mjs");
  const d = commandDiagnostic("npx", ["wrangler", "d1", "migrations", "apply", "tngo-tv-test"], "x".repeat(5000) + " CLOUDFLARE_API_TOKEN=abc123 ERROR near \"VIRTUAL\": " + "f".repeat(40));
  assert.equal(d.command, "npx wrangler d1 migrations apply");
  assert.ok(d.tail.length <= 1200); assert.match(d.tail, /ERROR near "VIRTUAL"/);
  assert.doesNotMatch(d.tail, /abc123|f{40}/);
});
