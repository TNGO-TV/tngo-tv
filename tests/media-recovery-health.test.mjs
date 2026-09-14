import test from "node:test";
import assert from "node:assert/strict";
import { checkRecoveryHealth } from "../scripts/media-recovery-health.mjs";
const token = "a".repeat(64);
const good = { recovery: { heartbeat: "recent" }, jobs: { processing: 1, stalled: 0, failed: 0, uncertainSubmissions: 0 }, checks: [] };

test("heartbeat checks detect stale runs, failures and review stops without exposing job data", async () => {
  for (const kind of ["healthy", "stale", "never_run", "failed", "stalled", "attention"]) {
    const data = structuredClone(good);
    if (kind === "stale" || kind === "never_run") data.recovery.heartbeat = kind;
    if (kind === "stalled") data.jobs.stalled = 1;
    if (kind === "failed") data.jobs.failed = 1;
    if (kind === "attention") data.checks.push({ outcome: "attention", jobId: "private-job" });
    const result = await checkRecoveryHealth({ token, fetchImpl: async (url, init) => {
      assert.equal(url, "https://tngotv.com/api/internal/media-recovery"); assert.equal(init.redirect, "error");
      return Response.json(data);
    } });
    assert.equal(result.healthy, kind === "healthy");
    assert.doesNotMatch(JSON.stringify(result), /private-job/);
  }
});

test("unreachable or malformed health is never reported healthy", async () => {
  for (const response of [new Response(null, { status: 401 }), Response.json({}), Response.json({ ...good, jobs: { ...good.jobs, failed: -1 } })]) {
    await assert.rejects(checkRecoveryHealth({ token, fetchImpl: async () => response }));
  }
  await assert.rejects(checkRecoveryHealth({ token: "short" }));
});
