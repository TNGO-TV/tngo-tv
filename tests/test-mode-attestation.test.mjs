import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { testModeAttestation } from "../lib/domain/test-mode-attestation.mjs";
import { inspectSettings, preflight } from "../scripts/cloudflare-test-preflight.mjs";
import { toTestConfig, TEST } from "../scripts/cloudflare-test-config.mjs";

const safe = { TNGO_ENVIRONMENT: "test", TNGO_CLERK_ENABLED: "false", STRIPE_TEST_CHECKOUT_ENABLED: "false" };
const storage = [{ type: "d1", name: "DB", id: TEST.d1.database_id }, { type: "r2_bucket", name: "BUCKET", bucket_name: TEST.r2.bucket_name }];
const metadata = values => ({ bindings: [...structuredClone(storage), ...Object.entries(values).map(([name, text]) => ({ name, text, type: "plain_text" }))] });
const config = () => toTestConfig({}, { preserveSettings: true });

test("test-mode receipt exposes only schema and booleans, accepting disabled or test-only providers", () => {
  const credentials = { ...safe, TNGO_CLERK_ENABLED: "true", CLERK_PUBLISHABLE_KEY: "pk_test_Zml4dHVyZS5jbGVyay5hY2NvdW50cy5kZXYk", CLERK_SECRET_KEY: "sk_test_fixtureonly", STRIPE_TEST_CHECKOUT_ENABLED: "true", STRIPE_TEST_SECRET_KEY: "sk_test_fixtureonly", STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixtureonly" };
  for (const settings of [safe, credentials]) {
    const receipt = testModeAttestation(settings);
    assert.equal(receipt.safe, true);
    assert.deepEqual(Object.keys(receipt).sort(), ["academyTestOnly", "clerkTestOnly", "environmentTest", "safe", "schemaVersion", "stripeTestOnly"]);
    assert.doesNotMatch(JSON.stringify(receipt), /fixture|pk_|sk_|whsec_|email/);
  }
});

test("live, missing, partial and ambiguous modes fail even with disabled flags", () => {
  for (const change of [
    { TNGO_ENVIRONMENT: "production" }, { TNGO_ENVIRONMENT: undefined },
    { TNGO_CLERK_ENABLED: undefined }, { STRIPE_TEST_CHECKOUT_ENABLED: undefined },
    { TNGO_CLERK_ENABLED: "true" }, { STRIPE_TEST_CHECKOUT_ENABLED: "true" },
    { CLERK_SECRET_KEY: "sk_live_fixtureonly" }, { STRIPE_TEST_SECRET_KEY: "sk_live_fixtureonly" },
    { STRIPE_TEST_WEBHOOK_SECRET: "whsec_fixtureonly" },
    { ACADEMY_ODOO_TARGET: "live" }, { ACADEMY_ODOO_ALLOW_LIVE: "true" }, { ACADEMY_ODOO_TARGET: "unknown" },
  ]) assert.equal(testModeAttestation({ ...safe, ...change }).safe, false, JSON.stringify(Object.keys(change)));
});

test("opaque secrets, duplicate bindings and foreign storage never pass metadata preflight", () => {
  inspectSettings(metadata(safe));
  for (const mutate of [
    m => m.bindings.push({ name: "STRIPE_TEST_SECRET_KEY", type: "secret_text" }),
    m => { m.bindings.find(b => b.name === "TNGO_ENVIRONMENT").type = "secret_text"; },
    m => m.bindings.push({ name: "TNGO_ENVIRONMENT", type: "plain_text", text: "test" }),
    m => { m.bindings[0].id = "another-database"; },
    m => { m.bindings[1].bucket_name = "another-bucket"; },
  ]) { const m = metadata(safe); mutate(m); assert.throws(() => inspectSettings(m), /^Error: TEST_/); }
});

test("preflight uses only existing credential GETs for one unambiguous account and pinned Worker", async () => {
  const calls = [], id = "a".repeat(32);
  const receipt = await preflight({ token: "existing-fixture-token", config: config(), fetchImpl: async (url, options) => {
    calls.push(url); assert.equal(options.method, "GET"); assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer existing-fixture-token");
    return Response.json({ success: true, result_info: { total_count: 1 }, result: calls.length === 1 ? [{ id }] : metadata(safe) });
  } });
  assert.deepEqual(calls, ["https://api.cloudflare.com/client/v4/accounts?per_page=5", `https://api.cloudflare.com/client/v4/accounts/${id}/workers/scripts/tngo-tv-test/settings`]);
  assert.deepEqual(receipt, { schemaVersion: 1, safe: true, worker: "tngo-tv-test" });
});

test("denials, redirects, malformed metadata and multiple accounts stop without retries or leaked responses", async () => {
  for (const response of [new Response("sensitive fixture", { status: 403 }), new Response("sensitive fixture", { status: 302 }), Response.json({ success: false, errors: ["sensitive fixture"] }), Response.json({ success: true, result: [{ id: "a".repeat(32) }], result_info: { total_count: 2 } })]) {
    let calls = 0;
    await assert.rejects(preflight({ token: "fixture", config: config(), fetchImpl: async () => { calls++; return response; } }), error => /^TEST_[A-Z_]+$/.test(error.message) && !error.message.includes("fixture"));
    assert.equal(calls, 1);
  }
  let calls = 0;
  await assert.rejects(preflight({ token: "", config: config(), fetchImpl: async () => { calls++; } }), /TEST_CREDENTIAL_UNAVAILABLE/);
  assert.equal(calls, 0);
});

async function route(dependencies) {
  const source = await readFile(new URL("../app/api/studio/test-mode-attestation/route.ts", import.meta.url), "utf8");
  const file = ts.createSourceFile("route.ts", source, ts.ScriptTarget.Latest, true);
  const body = file.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getFullText(file)).join("\n");
  const key = `__test_mode_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const code = ts.transpileModule(`const {${Object.keys(dependencies)}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`); } finally { delete globalThis[key]; }
}

test("attestation requires existing verified owner context and membership; caller identity headers cannot grant access", async () => {
  for (const context of [undefined, { user: null }, { user: { email: "fixture@example.invalid" }, canUseOwnerMembership: false }]) {
    let checked = false;
    const { GET } = await route({ env: safe, testModeAttestation: () => { checked = true; }, getCustomerContext: () => context, requireStudioOwner: () => { throw Error("must not authorize headers"); } });
    const response = await GET(new Request("https://tngotv.com/api/studio/test-mode-attestation", { headers: { "oai-authenticated-user-email": "owner@example.invalid" } }));
    assert.equal(response.status, 403); assert.equal(checked, false);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  }
  for (const denied of [true, false]) {
    let checks = 0;
    const { GET } = await route({ env: safe, testModeAttestation, getCustomerContext: () => ({ user: { email: "fixture@example.invalid" }, canUseOwnerMembership: true }), requireStudioOwner: async () => { checks++; return { response: denied ? new Response(null, { status: 403 }) : null }; } });
    const response = await GET(new Request("https://tngotv.com/api/studio/test-mode-attestation"));
    assert.equal(response.status, denied ? 403 : 200); assert.equal(checks, 1);
    if (!denied) assert.deepEqual(await response.json(), testModeAttestation(safe));
  }
  const { GET } = await route({ env: safe, testModeAttestation, getCustomerContext: () => { throw Error("must not authenticate production probe"); }, requireStudioOwner: () => { throw Error("must not query production membership"); } });
  assert.equal((await GET(new Request("https://tngo.tv/api/studio/test-mode-attestation"))).status, 404);
});
