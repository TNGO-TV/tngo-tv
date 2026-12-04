import { transpileFixture } from "./support/fixture-logger.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { checkRecoveryHealth } from "../scripts/media-recovery-health.mjs";
const token = "a".repeat(64);
const good = {
  recovery: { heartbeat: "recent" },
  jobs: { processing: 1, stalled: 0, failed: 0, uncertainSubmissions: 0 },
  checks: [],
};

test("heartbeat checks detect stale runs, failures and review stops without exposing job data", async () => {
  for (const kind of ["healthy", "stale", "never_run", "failed", "stalled", "attention"]) {
    const data = structuredClone(good);
    if (kind === "stale" || kind === "never_run") data.recovery.heartbeat = kind;
    if (kind === "stalled") data.jobs.stalled = 1;
    if (kind === "failed") data.jobs.failed = 1;
    if (kind === "attention") data.checks.push({ outcome: "attention", jobId: "private-job" });
    const result = await checkRecoveryHealth({
      token,
      fetchImpl: async (url, init) => {
        assert.equal(url, "https://tngo.tv/api/internal/media-recovery");
        assert.equal(init.redirect, "error");
        return Response.json(data);
      },
    });
    assert.equal(result.healthy, kind === "healthy");
    assert.doesNotMatch(JSON.stringify(result), /private-job/);
  }
});

test("unreachable or malformed health is never reported healthy", async () => {
  for (const response of [
    new Response(null, { status: 401 }),
    Response.json({}),
    Response.json({ ...good, jobs: { ...good.jobs, failed: -1 } }),
  ]) {
    await assert.rejects(checkRecoveryHealth({ token, fetchImpl: async () => response }));
  }
  await assert.rejects(checkRecoveryHealth({ token: "short" }));
});

test("intake reports the provider receipt rather than inferring readiness from a successful request", async () => {
  const source = await readFile(
    new URL("../lib/client/media-processing-message.ts", import.meta.url),
    "utf8",
  );
  const js = transpileFixture(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const { mediaProcessingMessage } = await import(
    "data:text/javascript;base64," + Buffer.from(js).toString("base64")
  );
  assert.match(
    mediaProcessingMessage("Fixture", { job: { status: "ready" }, replayed: true }),
    /is ready in the TNGO player/,
  );
  assert.match(
    mediaProcessingMessage("Fixture", { job: { status: "processing" }, replayed: true }),
    /continues processing/,
  );
  for (const status of ["provider_error", "failed"]) {
    const message = mediaProcessingMessage("Fixture", { job: { status } });
    assert.match(message, /confirmed processing failure/);
    assert.doesNotMatch(message, /is ready|being prepared|was handed/);
  }
  for (const payload of [null, {}, { job: { status: "unknown" } }]) {
    assert.match(mediaProcessingMessage("Fixture", payload), /readiness was not confirmed/);
  }
});
