import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { assertSiteIdentity, executionOptions, runSteps, siteId, validationSteps } from "../scripts/cloud-verify.mjs";

test("cloud validation accepts only the existing TNGO Site and bindings", () => {
  assert.doesNotThrow(() => assertSiteIdentity({ project_id: siteId, d1: "DB", r2: "BUCKET" }));
  for (const hosting of [null, {}, { project_id: "another-site", d1: "DB", r2: "BUCKET" }, { project_id: siteId, d1: "other", r2: "BUCKET" }, { project_id: siteId, d1: "DB", r2: "other" }]) {
    assert.throws(() => assertSiteIdentity(hosting), /existing TNGO Site/);
  }
});

test("cloud checks run build before tests, without deploying or migrating", () => {
  const steps = validationSteps(["tests/example.test.mjs"]);
  assert.deepEqual(steps.map((step) => step.name), ["Type-check", "Lint", "Production build", "Tests"]);
  assert.deepEqual(steps.at(-1).args, ["--test", "--test-concurrency=2", "tests/example.test.mjs"]);
  assert.ok(steps.every((step) => step.timeout > 0 && step.timeout <= 600_000));
  assert.equal(steps.at(-1).timeout, 600_000);
  assert.doesNotMatch(JSON.stringify(steps), /deploy|migrat|https?:|powershell/i);
  assert.throws(() => validationSteps([]), /empty test run/);
});

test("cloud checks stop at a failed or timed-out stage", () => {
  const steps = validationSteps(["tests/example.test.mjs"]);
  for (const result of [{ status: 1 }, { status: null, signal: "SIGTERM" }, { error: new Error("timeout") }]) {
    let calls = 0;
    assert.throws(() => runSteps(steps, () => { calls++; return result; }), /Type-check/);
    assert.equal(calls, 1);
  }
});

test("cloud checks run every stage when each succeeds", () => {
  const steps = validationSteps(["tests/example.test.mjs"]);
  const completed = [];
  runSteps(steps, (step) => { completed.push(step.name); return { status: 0 }; });
  assert.deepEqual(completed, steps.map((step) => step.name));
});

test("cloud stages enforce a hard timeout without shell or visible windows", () => {
  const options = executionOptions({ timeout: 180_000 });
  assert.equal(options.timeout, 180_000);
  assert.equal(options.killSignal, "SIGKILL");
  assert.equal(options.shell, false);
  assert.equal(options.windowsHide, true);
});

test("cloud child processes use the workspace temporary directory unless explicitly configured", () => {
  const options = executionOptions({ timeout: 5000 }, {});
  const expected = join(options.cwd, ".sites-runtime", "tmp");
  const child = spawnSync(process.execPath, ["-e", "process.stdout.write(require('node:os').tmpdir())"],
    { ...options, stdio: "pipe", encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, expected);
  assert.equal(executionOptions({ timeout: 5000 }, { TMPDIR: expected + "-explicit" }).env.TMPDIR, expected + "-explicit");
});
