import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const fixture = fileURLToPath(new URL("./support/broadcast-original-capture.py", import.meta.url));
for (const group of ["DurabilityTests", "FailureTests", "IntegrityTests", "PipeTests"]) {
  test("broadcast original capture: " + group, { timeout: 60_000 }, () => {
    const result = spawnSync("python3", ["-B", fixture, group], {
      encoding: "utf8",
      timeout: 55_000,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" },
    });
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, /\bOK\b/);
  });
}
