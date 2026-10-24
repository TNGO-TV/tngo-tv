// Authenticated GET-only preflight using the existing deployment credential.
// Opaque secret bindings are UNKNOWN, not proof of test mode. Never dump API
// responses, tokens, key prefixes, owners or setting values into workflow logs.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { TEST, assertIsolated } from "./cloudflare-test-config.mjs";
import { TEST_MODE_KEYS, testModeAttestation } from "../lib/domain/test-mode-attestation.mjs";

const failure = code => Object.assign(new Error(code), { code });
const root = "https://api.cloudflare.com/client/v4";
export function inspectSettings(settings) {
  const bindings = settings?.bindings;
  if (!Array.isArray(bindings)) throw failure("TEST_BINDINGS_UNKNOWN");
  const names = bindings.map(b => b.name);
  if (new Set(names).size !== names.length) throw failure("TEST_BINDINGS_AMBIGUOUS");
  const databases = bindings.filter(b => b.type === "d1"), buckets = bindings.filter(b => b.type === "r2_bucket");
  if (databases.length !== 1 || databases[0].name !== "DB" || databases[0].id !== TEST.d1.database_id
    || buckets.length !== 1 || buckets[0].name !== "BUCKET" || buckets[0].bucket_name !== TEST.r2.bucket_name) {
    throw failure("TEST_STORAGE_NOT_ISOLATED");
  }
  const values = {};
  for (const key of TEST_MODE_KEYS) {
    const binding = bindings.find(b => b.name === key);
    if (!binding) continue;
    if (binding.type !== "plain_text" || typeof binding.text !== "string") throw failure("TEST_MODE_OPAQUE");
    values[key] = binding.text;
  }
  if (!testModeAttestation(values).safe) throw failure("TEST_MODE_NOT_SAFE");
}

export async function preflight({ token, config, fetchImpl = fetch }) {
  if (!token) throw failure("TEST_CREDENTIAL_UNAVAILABLE");
  assertIsolated(config);
  if (config.d1_databases?.length !== 1 || config.d1_databases[0].binding !== "DB"
    || config.d1_databases[0].database_id !== TEST.d1.database_id
    || config.r2_buckets?.length !== 1 || config.r2_buckets[0].binding !== "BUCKET"
    || config.r2_buckets[0].bucket_name !== TEST.r2.bucket_name) throw failure("TEST_CONFIG_NOT_ISOLATED");
  if (config.keep_vars !== true || Object.keys(config.vars ?? {}).length) throw failure("TEST_SETTINGS_NOT_PRESERVED");
  async function get(path) {
    let response;
    try {
      response = await fetchImpl(root + path, { method: "GET", headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(15000) });
    } catch { throw failure("TEST_METADATA_UNAVAILABLE"); }
    if (!response.ok) throw failure(response.status === 401 || response.status === 403 ? "TEST_METADATA_ACCESS_DENIED" : "TEST_METADATA_UNAVAILABLE");
    const text = await response.text();
    if (text.length > 1_000_000) throw failure("TEST_METADATA_INVALID");
    let body;
    try { body = JSON.parse(text); } catch { throw failure("TEST_METADATA_INVALID"); }
    if (body.success !== true || !body.result) throw failure("TEST_METADATA_INVALID");
    return body;
  }
  const accounts = await get("/accounts?per_page=5");
  if (!Array.isArray(accounts.result) || accounts.result.length !== 1 || accounts.result_info?.total_count !== 1
    || !/^[a-f0-9]{32}$/.test(accounts.result[0].id)) throw failure("TEST_ACCOUNT_AMBIGUOUS");
  const account = accounts.result[0].id;
  if (config.account_id && config.account_id !== account) throw failure("TEST_ACCOUNT_MISMATCH");
  const settings = await get(`/accounts/${account}/workers/scripts/${TEST.name}/settings`);
  inspectSettings(settings.result);
  // The account is public metadata, but return only the fixed success receipt.
  return { schemaVersion: 1, safe: true, worker: TEST.name };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const config = JSON.parse(await readFile(process.argv[2], "utf8"));
    await preflight({ token: process.env.CLOUDFLARE_API_TOKEN, config });
    console.log("Test deployment preflight passed; existing mode and storage settings are isolated.");
  } catch (error) {
    const code = /^TEST_[A-Z_]+$/.test(error?.code ?? "") ? error.code : "TEST_PREFLIGHT_FAILED";
    console.error(`Test deployment stopped before remote writes: ${code}. No settings changed.`);
    process.exitCode = 1;
  }
}
