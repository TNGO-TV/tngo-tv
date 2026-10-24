import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { TEST, assertIsolated, toTestConfig } from "../scripts/cloudflare-test-config.mjs";

const production = { name: "tngo-tv", main: "index.js", routes: [{ pattern: "tngo.tv/*", zone_name: "tngo.tv" }],
  d1_databases: [{ binding: "DB", database_name: "tngo-tv", database_id: "1a8c5a4d-d405-4d0f-a3f4-4a1d48318bb5" }],
  r2_buckets: [{ binding: "BUCKET", bucket_name: "tngo-tv" }], vars: { A: "1" } };

test("test config replaces every production binding and removes routes", () => {
  const out = toTestConfig(production);
  assert.equal(out.name, "tngo-tv-test");
  assert.deepEqual(out.routes, [{ pattern: "tngotv.com", custom_domain: true }]);
  assert.equal(out.workers_dev, true);
  assert.deepEqual(out.d1_databases, [TEST.d1]);
  assert.deepEqual(out.r2_buckets, [TEST.r2]);
  assert.equal(out.vars.TNGO_ENVIRONMENT, "test");
  assert.equal(out.vars.A, "1");
  assert.equal(production.name, "tngo-tv", "input is not mutated");
});

test("isolation check refuses any production reference", () => {
  const ok = toTestConfig(production);
  assert.throws(() => assertIsolated({ ...ok, name: "tngo-tv" }), /named/);
  assert.throws(() => assertIsolated({ ...ok, d1_databases: production.d1_databases }), /production D1/);
  assert.throws(() => assertIsolated({ ...ok, r2_buckets: production.r2_buckets }), /production R2/);
  assert.throws(() => assertIsolated({ ...ok, routes: production.routes }), /hostname/);
  assert.throws(() => assertIsolated({ ...ok, routes: [{ pattern: "tngo.tv", custom_domain: true }] }), /hostname/);
  assert.throws(() => assertIsolated({ ...ok, routes: [{ pattern: "studio.tngo.tv", custom_domain: true }] }), /hostname/);
  assert.throws(() => assertIsolated({ ...ok, routes: [{ pattern: "evil.example", custom_domain: true }] }), /hostname/);
});

test("migration config targets only the test database", () => {
  const config = JSON.parse(readFileSync(new URL("../deploy/cloudflare-test/wrangler.migrations.json", import.meta.url), "utf8"));
  assert.deepEqual(config.d1_databases.map(d => [d.database_name, d.database_id]), [[TEST.d1.database_name, TEST.d1.database_id]]);
});

test("code-only test deploy submits no application vars and retains existing settings", () => {
  const input = { ...production, vars: { UNREVIEWED_SETTING: "must-not-upload" }, keep_vars: false };
  const out = toTestConfig(input, { preserveSettings: true });
  assert.deepEqual(out.vars, {});
  assert.equal(out.keep_vars, true);
  assert.deepEqual(out.d1_databases, [TEST.d1]);
  assert.deepEqual(out.r2_buckets, [TEST.r2]);
  assert.deepEqual(out.routes, [{ pattern: "tngotv.com", custom_domain: true }]);
  assert.equal(input.vars.UNREVIEWED_SETTING, "must-not-upload");
});
