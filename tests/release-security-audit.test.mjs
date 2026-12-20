import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";
import { evaluateMobSF } from "../scripts/security/mobsf-release-gate.mjs";

const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("release audit is dispatch-only, does not request credentials, and archives only reports", () => {
  const source = read(".github/workflows/release-security-audit.yml");
  const workflow = require("js-yaml").load(source);
  assert.deepEqual(Object.keys(workflow.on), ["workflow_dispatch"]);
  assert.deepEqual(workflow.permissions, { contents: "read" });
  assert.deepEqual(workflow.on.workflow_dispatch.inputs.k6_profile.options, [
    "smoke",
    "load_500",
    "stress_2000",
  ]);
  assert.equal(workflow.on.workflow_dispatch.inputs.k6_profile.default, "smoke");
  assert.doesNotMatch(source, /secrets\.|target_origin|pull_request:|push:/m);
  assert.match(source, /persist-credentials: false/);
  assert.match(source, /k6-summary\.html/);
});

test("MobSF requires valid evidence, zero highs and a score of at least 85", () => {
  const report = (score, findings = []) => ({ appsec: { high: findings, security_score: score } });
  assert.throws(() => evaluateMobSF({}));
  assert.throws(() => evaluateMobSF(report("85")));
  assert.throws(() => evaluateMobSF(report(101)));
  assert.equal(evaluateMobSF(report(84)).passed, false);
  assert.deepEqual(evaluateMobSF(report(100, [{ secret: "do not export" }])), {
    high: 1,
    score: 100,
    passed: false,
  });
  assert.equal(evaluateMobSF(report(85)).passed, true);
});

test("k6 keeps strict latency, error and zero-5xx gates on the isolated runner", () => {
  const source = read("scripts/load/tngo-k6-scale.js");
  assert.match(source, /p\(95\)<800/);
  assert.match(source, /rate<0\.001/);
  assert.match(source, /"checks\{gate:no_5xx\}": \["rate==1"\]/);
  assert.match(source, /tngo-synthetic-v1:/);
  assert.match(source, /maxRedirects: 0/);
});
