import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import yaml from "js-yaml";

const workflow = yaml.load(readFileSync(new URL("../.github/workflows/deploy-cloudflare-test.yml", import.meta.url), "utf8"));
const verify = workflow.jobs["verify-candidate"], deploy = workflow.jobs.deploy;
const branch = "refs/heads/claude/integrate-lanes-20261009";
const script = deploy.steps.find(step => step.name?.startsWith("Install, build")).run;

test("test deployment depends on successful verification of the same immutable commit", () => {
  assert.deepEqual(workflow.on.push.branches, [branch.replace("refs/heads/", "")]);
  assert.equal(workflow.on.pull_request, undefined);
  assert.equal(verify.if, `github.ref == '${branch}'`);
  assert.equal(deploy.if, `github.ref == '${branch}'`);
  assert.equal(deploy.needs, "verify-candidate");
  assert.equal(verify["continue-on-error"], undefined);
  assert.ok(verify.steps.every(step => !step["continue-on-error"]));
  assert.equal(verify.steps.find(step => step.uses?.startsWith("actions/checkout@")).with.ref, "${{ github.sha }}");
  assert.equal(deploy.steps.find(step => step.uses?.startsWith("actions/checkout@")).with.ref, "${{ needs.verify-candidate.outputs.sha }}");
  assert.ok(verify.steps.some(step => step.run === "node scripts/cloud-verify.mjs"));
  assert.match(verify.steps.find(step => step.id === "candidate").run, /git rev-parse HEAD/);
  for (const job of [verify, deploy]) assert.equal(job.steps.find(step => step.uses?.startsWith("actions/setup-node@")).with["node-version"], "22.23.4");
  const normalPath = JSON.stringify([verify, deploy]);
  assert.doesNotMatch(normalPath, /openssl|secret bulk|secret put|cloudflare-test-secrets|clerk-test-owner|odoo-test-(?:appointment|crm-routing|catalog-push)|TEST_CATALOG_TOKEN/);
  assert.deepEqual([...normalPath.matchAll(/secrets\.([A-Z_]+)/g)].map(match => match[1]), ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_API_TOKEN"]);
});

function runDeployment({ current = "a".repeat(40), candidate = "a".repeat(40), checkout = candidate, buildFailure = false, movedDuringBuild = false, unsafeMode = false } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "tngo-safe-deploy-")), bin = join(dir, "bin"), log = join(dir, "calls");
  mkdirSync(bin);
  const stub = `#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
const name=path.basename(process.argv[1]),args=process.argv.slice(2),env=process.env;
fs.appendFileSync(env.STUB_LOG,JSON.stringify([name,...args])+'\\n');
if(name==='git'){
 if(args[0]==='rev-parse') console.log(env.STUB_CHECKOUT);
 else if(args[0]==='ls-remote') console.log((fs.existsSync(env.STUB_LOG+'.moved')?'b'.repeat(40):env.STUB_CURRENT)+'\\t${branch}');
 else process.exit(99);
}else if(name==='npm'){
 if(![['run','install:ci'],['run','build']].some(x=>JSON.stringify(x)===JSON.stringify(args)))process.exit(99);
 if(args[1]==='build'){if(env.STUB_BUILD_FAILURE==='1')process.exit(42);if(env.STUB_MOVE==='1')fs.writeFileSync(env.STUB_LOG+'.moved','1');}
}else if(name==='node'){
 if(args[0]==='scripts/cloudflare-test-preflight.mjs'){
  if(args[1]!=='isolated-test-config.json')process.exit(99);
  process.exit(env.STUB_UNSAFE_MODE==='1'?43:0);
 }
 if(JSON.stringify(args)!==JSON.stringify(['scripts/cloudflare-test-config.mjs','dist','--preserve-settings']))process.exit(99);
 console.log('isolated-test-config.json');
}else if(name==='npx'){
 const allowed=[['wrangler','d1','migrations','apply','tngo-tv-test','--remote','--config','deploy/cloudflare-test/wrangler.migrations.json'],['wrangler','deploy','--config','isolated-test-config.json','--keep-vars']];
 if(!allowed.some(x=>JSON.stringify(x)===JSON.stringify(args)))process.exit(99);
 if(args[1]==='deploy')console.log('https://tngo-tv-test.example.workers.dev');
}else if(name==='curl')console.log('200');
else process.exit(99);
`;
  // Absolute interpreter prevents the stub named node from recursively invoking itself.
  for (const name of ["git", "npm", "node", "npx", "curl"]) writeFileSync(join(bin, name), stub.replace("#!/usr/bin/env node", `#!${process.execPath}`), { mode: 0o755 });
  try {
    const result = spawnSync("bash", ["-c", script], { cwd: dir, encoding: "utf8", env: {
      PATH: `${bin}:/usr/bin:/bin`, VERIFIED_SHA: candidate, GITHUB_SHA: candidate,
      STUB_LOG: log, STUB_CURRENT: current, STUB_CHECKOUT: checkout,
      STUB_BUILD_FAILURE: buildFailure ? "1" : "0", STUB_MOVE: movedDuringBuild ? "1" : "0",
      STUB_UNSAFE_MODE: unsafeMode ? "1" : "0",
    } });
    const calls = readFileSync(log, "utf8").trim().split("\n").map(line => JSON.parse(line));
    return { result, calls };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("actual deploy shell preserves settings and invokes only test migration/deploy", () => {
  const { result, calls } = runDeployment();
  assert.equal(result.status, 0, result.stderr);
  assert.ok(calls.findIndex(c => c[1] === "scripts/cloudflare-test-preflight.mjs") < calls.findIndex(c => c[0] === "npx"));
  assert.deepEqual(calls.filter(c => c[0] === "npx").map(c => c.slice(1)), [
    ["wrangler", "d1", "migrations", "apply", "tngo-tv-test", "--remote", "--config", "deploy/cloudflare-test/wrangler.migrations.json"],
    ["wrangler", "deploy", "--config", "isolated-test-config.json", "--keep-vars"],
  ]);
});

for (const [name, scenario] of Object.entries({ wrongCheckout: { checkout: "b".repeat(40) }, staleCandidate: { current: "b".repeat(40) }, movedDuringBuild: { movedDuringBuild: true }, failedBuild: { buildFailure: true }, unsafeOrUnknownModes: { unsafeMode: true } })) {
  test(`${name} stops before any remote migration or deployment`, () => {
    const { result, calls } = runDeployment(scenario);
    assert.notEqual(result.status, 0);
    assert.equal(calls.some(c => c[0] === "npx"), false);
  });
}

test("missing credential fails without reporting a deployment", () => {
  const step = deploy.steps.find(step => step.name === "Require existing Cloudflare credential");
  const result = spawnSync("bash", ["-c", step.run], { encoding: "utf8", env: { PATH: "/usr/bin:/bin", CLOUDFLARE_API_TOKEN: "" } });
  assert.notEqual(result.status, 0);
  assert.match(result.stdout, /nothing was deployed/);
});
