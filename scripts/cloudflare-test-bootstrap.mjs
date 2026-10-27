// Normal test workflow only. No credentials are stored in generated artifacts.
import { readFile, writeFile, readdir } from "node:fs/promises";
import { dirname, resolve, relative } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { TEST, assertIsolated } from "./cloudflare-test-config.mjs";
import { inspectSettings } from "./cloudflare-test-preflight.mjs";
import { ATTEST_PATH, ATTEST_FAILURE_STAGES } from "../lib/domain/test-runtime-guard.mjs";

const fail = code => Object.assign(new Error(code), { code });
const apiRoot = "https://api.cloudflare.com/client/v4";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const modeNames = ["safe", "environmentTest", "clerkTestOnly", "stripeTestOnly", "academyTestOnly"];
export function inspectBootstrapSettings(settings) {
  try { inspectSettings(settings); }
  catch (error) {
    // Runtime attestation, not metadata, is authoritative for hidden modes.
    // Storage and duplicate bindings still fail before any deployment.
    if (error.code !== "TEST_MODE_OPAQUE") throw error;
  }
}
export async function cloudflareGet(path, { token, fetchImpl = fetch }) {
  let response;
  try { response = await fetchImpl(apiRoot + path, { method: "GET", headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(15000) }); }
  catch { throw fail("TEST_METADATA_UNAVAILABLE"); }
  if (!response.ok) throw fail([401, 403].includes(response.status) ? "TEST_METADATA_ACCESS_DENIED" : "TEST_METADATA_UNAVAILABLE");
  let body;
  try { const text = await response.text(); if (text.length > 1_000_000) throw Error(); body = JSON.parse(text); } catch { throw fail("TEST_METADATA_INVALID"); }
  if (body.success !== true || !body.result) throw fail("TEST_METADATA_INVALID");
  return body;
}
export function currentVersionSnapshot(body) {
  const deployment = body?.result?.deployments?.[0];
  const version = deployment?.versions?.[0];
  const versionsLength = Array.isArray(deployment?.versions) ? deployment.versions.length : 0;
  const percentage = version && Number.isFinite(Number(version.percentage)) ? Number(version.percentage) : null;
  const actualVersionId = typeof version?.version_id === "string" && uuid.test(version.version_id) ? version.version_id : null;
  return { actualVersionId, versionsLength, percentage };
}
export function assertCurrentVersion(body, versionId) {
  const deployment = body?.result?.deployments?.[0];
  if (!uuid.test(versionId) || !deployment || deployment.versions?.length !== 1
    || deployment.versions[0].version_id !== versionId || deployment.versions[0].percentage !== 100) throw fail("TEST_VERSION_MISMATCH");
}
export async function awaitCurrentVersion(getDeployments, versionId, {
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
  attempts = 30,
  delayMs = 500,
} = {}) {
  if (!Number.isInteger(attempts) || attempts < 1 || attempts > 120) throw fail("TEST_VERSION_MISMATCH");
  if (!Number.isInteger(delayMs) || delayMs < 0 || delayMs > 5000) throw fail("TEST_VERSION_MISMATCH");
  let lastBody, lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    lastBody = await getDeployments();
    try {
      assertCurrentVersion(lastBody, versionId);
      return lastBody;
    } catch (error) {
      lastError = error;
      if (error?.code !== "TEST_VERSION_MISMATCH" || attempt === attempts - 1) break;
      await sleep(delayMs);
    }
  }
  const error = lastError?.code === "TEST_VERSION_MISMATCH" ? lastError : fail("TEST_VERSION_MISMATCH");
  error.versionDiagnostic = { expectedVersionId: versionId, ...currentVersionSnapshot(lastBody) };
  throw error;
}
export function bootstrapClosureDiagnostic(error) {
  const diagnostic = error?.bootstrapDiagnostic;
  if (!diagnostic || !["document", "asset"].includes(diagnostic.resource)
    || !Number.isInteger(diagnostic.httpStatus) || diagnostic.httpStatus < 200
    || diagnostic.httpStatus > 599 || diagnostic.httpStatus === 503) return null;
  return { resource: diagnostic.resource, httpStatus: diagnostic.httpStatus };
}
export function validateReceipt(receipt, expected, now = Date.now()) {
  const keys = ["schemaVersion", "safe", "environmentTest", "clerkTestOnly", "stripeTestOnly", "academyTestOnly", "nonce", "sha", "buildId", "phase", "issuedAt"].sort();
  if (!receipt || JSON.stringify(Object.keys(receipt).sort()) !== JSON.stringify(keys)
    || receipt.schemaVersion !== 1 || receipt.nonce !== expected.nonce || receipt.sha !== expected.sha
    || receipt.buildId !== expected.buildId || receipt.phase !== expected.phase
    || !Number.isSafeInteger(receipt.issuedAt) || Math.abs(now - receipt.issuedAt) > 30000) throw fail("TEST_RECEIPT_INVALID");
  if (modeNames.some(key => typeof receipt[key] !== "boolean")) throw fail("TEST_RECEIPT_INVALID");
  if (modeNames.some(key => receipt[key] !== true)) {
    const error = fail("TEST_RUNTIME_MODE_NOT_SAFE");
    error.modeChecks = Object.fromEntries(modeNames.map(key => [key, receipt[key]]));
    throw error;
  }
}
// A receipt that is well formed and answers our nonce, but names another sha/build/phase,
// came from an edge location still serving the previous version just after a deploy.
export function staleReceiptFields(receipt, expected) {
  if (!receipt || typeof receipt !== "object" || receipt.nonce !== expected.nonce) return null;
  const fields = ["sha", "buildId", "phase"].filter(key => receipt[key] !== expected[key]);
  return fields.length ? fields : null;
}
export async function attestRuntime({ identity, versionId, token, fetchImpl = fetch, now = Date.now, nonce = randomBytes(32).toString("hex"), waitForVersion = false, sleep, staleAttempts = 20, staleDelayMs = 1500 }) {
  const path = `/accounts/${identity.account}/workers/scripts/${TEST.name}`;
  const get = suffix => cloudflareGet(path + suffix, { token, fetchImpl });
  inspectBootstrapSettings((await get("/settings")).result);
  if (waitForVersion) await awaitCurrentVersion(() => get("/deployments"), versionId, sleep === undefined ? {} : { sleep });
  else assertCurrentVersion(await get("/deployments"), versionId);
  const pause = sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  for (let attempt = 1; ; attempt++) {
  let response;
  try { response = await fetchImpl(identity.origin + ATTEST_PATH, { method: "GET", headers: { Authorization: `Bearer ${token}`, "x-tngo-attestation-nonce": nonce }, redirect: "error", signal: AbortSignal.timeout(20000) }); }
  catch { throw fail("TEST_ATTESTATION_UNAVAILABLE"); }
  if (!response.ok) {
    const accessDenied = [401, 403].includes(response.status);
    const error = fail(accessDenied ? "TEST_ATTESTATION_ACCESS_DENIED" : "TEST_ATTESTATION_UNAVAILABLE");
    if (accessDenied) {
      const stage = response.headers.get("x-tngo-attestation-failure");
      // Diagnostics never authorize a receipt, and arbitrary edge/provider
      // headers or bodies must never reach logs. An absent marker is unknown.
      error.attestationDiagnostic = { httpStatus: response.status,
        stage: ATTEST_FAILURE_STAGES.includes(stage) ? stage : "unclassified" };
    }
    throw error;
  }
  let receipt;
  try { const text = await response.text(); if (text.length > 4096) throw Error(); receipt = JSON.parse(text); } catch { throw fail("TEST_RECEIPT_INVALID"); }
  const stale = staleReceiptFields(receipt, { ...identity, nonce });
  if (stale) {
    // Only identity mismatches from a lagging edge are retried; every other check stays strict.
    if (attempt < staleAttempts) { await pause(staleDelayMs); continue; }
    const error = fail("TEST_RECEIPT_INVALID"); error.staleFields = stale; throw error;
  }
  validateReceipt(receipt, { ...identity, nonce }, now());
  assertCurrentVersion(await get("/deployments"), versionId);
  inspectBootstrapSettings((await get("/settings")).result);
  return receipt;
  }
}
async function hashFiles(root, hash, base = root) {
  for (const entry of (await readdir(root, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".tngo-test-")) continue;
    const file = resolve(root, entry.name);
    if (entry.isDirectory()) await hashFiles(file, hash, base);
    else if (entry.isFile()) { const bytes = await readFile(file); hash.update(relative(base, file) + "\0" + bytes.length + "\0"); hash.update(bytes); }
    else throw fail("TEST_ARTIFACT_UNSUPPORTED");
  }
}
function assertTestConfig(config) {
  assertIsolated(config);
  if (config.keep_vars !== true || Object.keys(config.vars ?? {}).length) throw fail("TEST_CONFIG_NOT_PRESERVED");
  if (config.d1_databases?.length !== 1 || config.d1_databases[0].binding !== "DB" || config.d1_databases[0].database_id !== TEST.d1.database_id
    || config.r2_buckets?.length !== 1 || config.r2_buckets[0].binding !== "BUCKET" || config.r2_buckets[0].bucket_name !== TEST.r2.bucket_name) throw fail("TEST_CONFIG_NOT_ISOLATED");
}
async function firstAsset(dir, prefix = "") {
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name.startsWith(".")) continue;
    const path = prefix + "/" + encodeURIComponent(entry.name);
    if (entry.isFile() && /\.(?:css|js|svg|png|webp|ico)$/.test(entry.name)) return path;
    if (entry.isDirectory()) { const found = await firstAsset(resolve(dir, entry.name), path); if (found) return found; }
  }
}
export function preserveExistingBindings(config, bindings) {
  const output = structuredClone(config);
  const allowed = new Set(["plain_text", "secret_text", "d1", "r2_bucket", "images", "assets", "version_metadata"]);
  if (!Array.isArray(bindings) || bindings.some(b => !allowed.has(b.type))) throw fail("TEST_UNREVIEWED_BINDING");
  for (const [type, key] of [["images", "images"], ["version_metadata", "version_metadata"], ["assets", "assets"]]) {
    const found = bindings.filter(b => b.type === type);
    if (found.length > 1 || (output[key]?.binding && !found.length)) throw fail("TEST_BINDINGS_NOT_PRESERVED");
    if (found.length) output[key] = { ...output[key], binding: found[0].name };
  }
  return output;
}
export async function prepareArtifacts(configPath, identity, { bindings } = {}) {
  let config = JSON.parse(await readFile(configPath, "utf8"));
  assertTestConfig(config);
  if (bindings) config = preserveExistingBindings(config, bindings);
  if (!/^[a-f0-9]{40}$/.test(identity.sha) || !/^[a-f0-9]{32}$/.test(identity.account)
    || config.keep_vars !== true || Object.keys(config.vars ?? {}).length || !config.main) throw fail("TEST_CONFIG_NOT_PRESERVED");
  if (config.durable_objects?.bindings?.length || config.queues?.consumers?.length || config.workflows?.length) throw fail("TEST_UNREVIEWED_ENTRYPOINT");
  const dir = dirname(resolve(configPath)), main = resolve(dir, config.main);
  if (!main.startsWith(dir + "/") || main.includes(".tngo-test-")) throw fail("TEST_ENTRYPOINT_INVALID");
  const hash = createHash("sha256").update(identity.sha);
  await hashFiles(dir, hash);
  if (config.assets?.directory) await hashFiles(resolve(dir, config.assets.directory), hash);
  hash.update(await readFile(new URL("../lib/domain/test-runtime-guard.mjs", import.meta.url)));
  hash.update(await readFile(new URL("../lib/domain/test-mode-attestation.mjs", import.meta.url)));
  const buildId = hash.digest("hex");
  await writeFile(resolve(dir, ".tngo-test-mode.mjs"), await readFile(new URL("../lib/domain/test-mode-attestation.mjs", import.meta.url)));
  const guard = (await readFile(new URL("../lib/domain/test-runtime-guard.mjs", import.meta.url), "utf8")).replace('"./test-mode-attestation.mjs"', '"./.tngo-test-mode.mjs"');
  await writeFile(resolve(dir, ".tngo-test-runtime.mjs"), guard);
  if (!config.assets?.directory) throw fail("TEST_ASSETS_UNKNOWN");
  const assetProbe = await firstAsset(resolve(dir, config.assets.directory));
  if (!assetProbe) throw fail("TEST_ASSETS_UNKNOWN");
  const phases = {};
  for (const phase of ["bootstrap", "active"]) {
    const bound = { ...identity, buildId, phase, databaseId: TEST.d1.database_id };
    const entry = `.tngo-test-${phase}.mjs`;
    await writeFile(resolve(dir, entry), `import { createTestRuntimeGuard } from './.tngo-test-runtime.mjs';\nexport default createTestRuntimeGuard({identity:${JSON.stringify(bound)},loadApp:()=>import(${JSON.stringify("./" + relative(dir, main))})});\n`);
    // Closed phase intercepts every asset. Active phase restores asset-first
    // delivery; this app has no ASSETS binding to serve files from its handler.
    // Only attestation must precede static routing in the active phase.
    const originalFirst = config.assets.run_worker_first;
    const runWorkerFirst = phase === "bootstrap" || originalFirst === true ? true
      : [...new Set([...(Array.isArray(originalFirst) ? originalFirst : []), ATTEST_PATH])];
    const output = { ...config, account_id: identity.account, main: entry, assets: { ...config.assets, run_worker_first: runWorkerFirst } };
    const path = resolve(dir, `.tngo-test-${phase}.json`);
    await writeFile(path, JSON.stringify(output, null, 2) + "\n");
    phases[phase] = { config: path, identity: bound, assetProbe };
  }
  return phases;
}
/** Which command failed and the end of its output, with anything secret-shaped removed. */
export function commandDiagnostic(command, args, output) {
  const redact = text => String(text).replace(/[A-Za-z0-9_\-]{32,}/g, "[redacted]").replace(/(token|secret|key|password|authorization)\S*\s*[:=]\s*\S+/gi, "$1=[redacted]");
  return { command: redact([command, ...args.slice(0, 4)].join(" ")).slice(0, 200), tail: redact(output.slice(-1200)).replace(/\s+/g, " ").trim() };
}
async function run(command, args) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(command, args, { env: process.env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    const collect = chunk => { output += chunk.toString(); if (output.length > 8_000_000) child.kill(); };
    child.stdout.on("data", collect); child.stderr.on("data", collect);
    const failed = () => { const error = fail("TEST_COMMAND_FAILED"); error.commandDiagnostic = commandDiagnostic(command, args, output); return error; };
    child.on("error", () => reject(failed()));
    child.on("close", code => code === 0 ? resolveRun(output) : reject(failed()));
  });
}
// Only these branches may reach the isolated test Worker. The integration branch is the default;
// the beta batch may be shown as a planning preview by manual dispatch (owner, 27 Oct).
export const TEST_CANDIDATE_BRANCHES = ["claude/integrate-lanes-20261009", "claude/beta-batch"];
export async function deployTestCandidate({ configPath, sha, token, candidateBranch = TEST_CANDIDATE_BRANCHES[0], fetchImpl = fetch, runCommand = run, prepare = prepareArtifacts, attest = attestRuntime, report = () => {} }) {
  if (!token) throw fail("TEST_CREDENTIAL_UNAVAILABLE");
  if (!/^[a-f0-9]{40}$/.test(sha)) throw fail("TEST_CANDIDATE_INVALID");
  if (!TEST_CANDIDATE_BRANCHES.includes(candidateBranch)) throw fail("TEST_CANDIDATE_INVALID");
  const current = async () => {
    if ((await runCommand("git", ["rev-parse", "HEAD"])).trim() !== sha
      || (await runCommand("git", ["ls-remote", "origin", `refs/heads/${candidateBranch}`])).split(/\s/)[0] !== sha) throw fail("TEST_CANDIDATE_SUPERSEDED");
  };
  await current();
  const config = JSON.parse(await readFile(configPath, "utf8")); assertTestConfig(config);
  const api = path => cloudflareGet(path, { token, fetchImpl });
  const accounts = await api("/accounts?per_page=5");
  if (accounts.result.length !== 1 || accounts.result_info?.total_count !== 1 || !/^[a-f0-9]{32}$/.test(accounts.result[0]?.id)) throw fail("TEST_ACCOUNT_AMBIGUOUS");
  const account = accounts.result[0].id;
  if (config.account_id && config.account_id !== account) throw fail("TEST_ACCOUNT_MISMATCH");
  const settings = (await api(`/accounts/${account}/workers/scripts/${TEST.name}/settings`)).result;
  inspectBootstrapSettings(settings);
  preserveExistingBindings(config, settings.bindings); // Reject unreviewed bindings before code deployment.
  const subdomain = (await api(`/accounts/${account}/workers/subdomain`)).result?.subdomain;
  if (typeof subdomain !== "string" || !/^[a-z0-9-]+$/.test(subdomain)) throw fail("TEST_ORIGIN_UNKNOWN");
  const origin = `https://${TEST.name}.${subdomain}.workers.dev`;
  const phases = await prepare(configPath, { account, origin, sha }, { bindings: settings.bindings });
  const deploy = async phase => {
    await current();
    const output = await runCommand("npx", ["wrangler", "deploy", "--config", phases[phase].config, "--keep-vars"]);
    const matches = [...output.matchAll(/Current Version ID:\s*([a-f0-9-]+)/g)];
    if (matches.length !== 1 || !uuid.test(matches[0][1])) throw fail("TEST_DEPLOYMENT_VERSION_UNKNOWN");
    const versionId = matches[0][1];
    report({ event: "code_deployed", phase, sha, versionId });
    await attest({ identity: phases[phase].identity, versionId, token, fetchImpl, waitForVersion: true });
    if (phase === "bootstrap") {
      for (const path of ["/", phases.bootstrap.assetProbe]) {
        if (!path || !path.startsWith("/") || path.startsWith("//")) throw fail("TEST_ASSETS_UNKNOWN");
        const response = await fetchImpl(origin + path, { redirect: "error", signal: AbortSignal.timeout(20000) });
        if (response.status !== 503) {
          const error = fail("TEST_BOOTSTRAP_NOT_CLOSED");
          error.bootstrapDiagnostic = { resource: path === "/" ? "document" : "asset", httpStatus: response.status };
          throw error;
        }
      }
    }
    return versionId;
  };
  const bootstrapVersion = await deploy("bootstrap");
  await current();
  await attest({ identity: phases.bootstrap.identity, versionId: bootstrapVersion, token, fetchImpl });
  await current();
  await runCommand("npx", ["wrangler", "d1", "migrations", "apply", TEST.name, "--remote", "--config", "deploy/cloudflare-test/wrangler.migrations.json"]);
  report({ event: "test_migrations_applied", sha });
  await attest({ identity: phases.bootstrap.identity, versionId: bootstrapVersion, token, fetchImpl });
  const activeVersion = await deploy("active");
  const response = await fetchImpl(origin + "/", { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (response.status !== 200) throw fail("TEST_SITE_CHECK_FAILED");
  const receipt = { schemaVersion: 1, sha, bootstrapVersion, activeVersion, origin, httpStatus: 200 };
  report({ event: "test_deployment_checked", ...receipt });
  return receipt;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await deployTestCandidate({ configPath: process.argv[2], sha: process.argv[3], token: process.env.CLOUDFLARE_API_TOKEN, candidateBranch: process.env.TNGO_TEST_CANDIDATE_BRANCH || undefined,
      report: receipt => console.log("TEST_DEPLOYMENT_EVIDENCE " + JSON.stringify(receipt)) });
  } catch (error) {
    const closure = bootstrapClosureDiagnostic(error);
    if (closure) console.error("TEST_BOOTSTRAP_DIAGNOSTIC " + JSON.stringify(closure));
    const version = error?.versionDiagnostic;
    if (version && typeof version.expectedVersionId === "string" && uuid.test(version.expectedVersionId)
      && (version.actualVersionId === null || uuid.test(version.actualVersionId))
      && Number.isInteger(version.versionsLength) && (version.percentage === null || Number.isFinite(version.percentage))) {
      console.error("TEST_VERSION_DIAGNOSTIC " + JSON.stringify({ expectedVersionId: version.expectedVersionId, actualVersionId: version.actualVersionId, versionsLength: version.versionsLength, percentage: version.percentage }));
    }
    const diagnostic = error?.attestationDiagnostic;
    if ([401, 403].includes(diagnostic?.httpStatus)
      && [...ATTEST_FAILURE_STAGES, "unclassified"].includes(diagnostic?.stage)) {
      console.error("TEST_ATTESTATION_DIAGNOSTIC " + JSON.stringify({ httpStatus: diagnostic.httpStatus, stage: diagnostic.stage }));
    }
    const modeChecks = Object.fromEntries(modeNames.filter(key => typeof error?.modeChecks?.[key] === "boolean").map(key => [key, error.modeChecks[key]]));
    if (Object.keys(modeChecks).length) console.error("TEST_MODE_CHECKS " + JSON.stringify(modeChecks));
    if (error?.commandDiagnostic) {
      console.error("TEST_COMMAND_DIAGNOSTIC " + JSON.stringify(error.commandDiagnostic));
      if (process.env.GITHUB_ACTIONS === "true") console.log(`::error title=Test command failed::${error.commandDiagnostic.command} :: ${error.commandDiagnostic.tail.replace(/%/g, "%25")}`);
    }
    const stopCode = /^TEST_[A-Z_]+$/.test(error?.code ?? "") ? error.code : "TEST_BOOTSTRAP_FAILED";
    console.error(`Test deployment stopped: ${stopCode}. No settings or credentials changed; no alternate deployment attempted.`);
    // Surface the sanitized stop code as a GitHub annotation so it is visible without the raw log.
    if (process.env.GITHUB_ACTIONS === "true") console.log(`::error title=Test deployment stopped::${stopCode}${version?.expectedVersionId ? ` (version mismatch: ${version.versionsLength} versions, ${version.percentage ?? "?"}%)` : ""}${diagnostic?.stage ? ` (attestation ${diagnostic.httpStatus} at ${diagnostic.stage})` : ""}${Array.isArray(error?.staleFields) ? ` (edge still serving another ${error.staleFields.filter(f => ["sha", "buildId", "phase"].includes(f)).join("/")})` : ""}`);
    process.exitCode = 1;
  }
}
