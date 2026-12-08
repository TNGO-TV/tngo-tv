import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import {
  executionOptions,
  runSteps,
  testConcurrency,
  testShard,
  testTimeoutMs,
  validationSteps,
} from "../scripts/cloud-verify.mjs";

import { localBindings } from "../build/local-bindings.ts";

test("local development uses the D1 and R2 binding names expected by the Worker", () => {
  assert.deepEqual(localBindings, { d1: "DB", r2: "BUCKET" });
});

test("cloud checks run build before tests, without deploying or migrating", () => {
  const steps = validationSteps(["tests/example.test.mjs"]);
  assert.deepEqual(
    steps.map((step) => step.name),
    ["Type-check", "Lint", "Production build", "Tests"],
  );
  assert.deepEqual(steps.at(-1).args, [
    "--import=./tests/support/d1-changes.mjs",
    "--test",
    "--test-concurrency=2",
    "tests/example.test.mjs",
  ]);
  assert.ok(steps.every((step) => step.timeout > 0 && step.timeout <= 600_000));
  assert.equal(steps.at(-1).timeout, 600_000);
  assert.doesNotMatch(JSON.stringify(steps), /deploy|migrat|https?:|powershell/i);
  assert.throws(() => validationSteps([]), /empty test run/);
});

test("CI may raise test concurrency and deadline within fixed bounds", () => {
  const steps = validationSteps(["tests/example.test.mjs"], {
    TNGO_TEST_CONCURRENCY: "4",
    TNGO_TEST_TIMEOUT_MS: "2100000",
  });
  assert.deepEqual(steps.at(-1).args, [
    "--import=./tests/support/d1-changes.mjs",
    "--test",
    "--test-concurrency=4",
    "tests/example.test.mjs",
  ]);
  assert.equal(steps.at(-1).timeout, 2_100_000);
  for (const bad of ["0", "17", "2.5", "x"])
    assert.equal(testConcurrency({ TNGO_TEST_CONCURRENCY: bad }), 2);
  for (const bad of ["59999", "2400001", "x"])
    assert.equal(testTimeoutMs({ TNGO_TEST_TIMEOUT_MS: bad }), 600_000);
});

test("CI runs the checks once and the tests in shards that cover every file", () => {
  const files = ["tests/a.test.mjs", "tests/b.test.mjs"];
  assert.deepEqual(
    validationSteps(files, { TNGO_VERIFY_PART: "checks" }).map((step) => step.name),
    ["Type-check", "Lint", "Production build"],
  );
  const [shard] = validationSteps(files, {
    TNGO_VERIFY_PART: "tests",
    TNGO_TEST_SHARD: "2/4",
    TNGO_TEST_CONCURRENCY: "4",
  });
  assert.equal(shard.name, "Tests (shard 2/4)");
  assert.deepEqual(shard.args, [
    "--import=./tests/support/d1-changes.mjs",
    "--test",
    "--test-concurrency=4",
    "--test-shard=2/4",
    ...files,
  ]);
  assert.equal(testShard({}), null);
  for (const bad of ["0/4", "5/4", "1/17", "1-4", "x"])
    assert.throws(() => testShard({ TNGO_TEST_SHARD: bad }), /Invalid TNGO_TEST_SHARD/);
  assert.throws(
    () => validationSteps(files, { TNGO_VERIFY_PART: "lint" }),
    /Invalid TNGO_VERIFY_PART/,
  );
});

test("cloud checks stop at a failed or timed-out stage", () => {
  const steps = validationSteps(["tests/example.test.mjs"]);
  for (const result of [
    { status: 1 },
    { status: null, signal: "SIGTERM" },
    { error: new Error("timeout") },
  ]) {
    let calls = 0;
    assert.throws(
      () =>
        runSteps(steps, () => {
          calls++;
          return result;
        }),
      /Type-check/,
    );
    assert.equal(calls, 1);
  }
});

test("cloud checks run every stage when each succeeds", () => {
  const steps = validationSteps(["tests/example.test.mjs"]);
  const completed = [];
  runSteps(steps, (step) => {
    completed.push(step.name);
    return { status: 0 };
  });
  assert.deepEqual(
    completed,
    steps.map((step) => step.name),
  );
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
  const child = spawnSync(
    process.execPath,
    ["-e", "process.stdout.write(require('node:os').tmpdir())"],
    { ...options, stdio: "pipe", encoding: "utf8" },
  );
  assert.equal(child.status, 0, child.stderr);
  assert.equal(child.stdout, expected);
  assert.equal(
    executionOptions({ timeout: 5000 }, { TMPDIR: expected + "-explicit" }).env.TMPDIR,
    expected + "-explicit",
  );
});
