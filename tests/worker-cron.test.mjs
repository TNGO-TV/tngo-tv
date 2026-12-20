import assert from "node:assert/strict";
import test from "node:test";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("Worker cron dispatch runs maintenance jobs on the 15-minute schedule only", async () => {
  const calls = [];
  const worker = (
    await loadD1Module("worker/index.ts", {
      then: undefined, // Dynamic import promises inspect the module namespace for a then method.
      publishScheduledNews: async () => calls.push("publish"),
      recoverMediaJobs: async () => calls.push("recover"),
      runAccountPurgeBatch: async () => calls.push("purge"),
      deleteTriggerIdentity: async () => {},
      collectH5pDrafts: async () => calls.push("drafts"),
    })
  ).default;
  for (const [cron, expected] of [
    ["0 10 * * 1", []],
    ["*/30 4-9 * * 1", []],
    ["*/15 * * * *", ["drafts", "publish", "purge", "recover"]],
    ["0 0 * * *", []],
  ]) {
    const work = [];
    calls.length = 0;
    await worker.scheduled(
      { cron },
      {
        DB: {},
        BUCKET: {},
        TRIGGER_ACCOUNT_ADMIN: { fetch: async () => Response.json({ deleted: true }) },
      },
      { waitUntil: (job) => work.push(job) },
    );
    await Promise.all(work);
    assert.deepEqual(calls.sort(), expected, cron);
  }
});
