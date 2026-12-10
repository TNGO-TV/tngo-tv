import assert from "node:assert/strict";
import test from "node:test";
import { loadD1Module } from "./support/academy-d1-fixture.mjs";

test("Worker cron dispatch keeps the Monday newsroom sync separate from maintenance", async () => {
  const calls = [];
  const worker = (
    await loadD1Module("worker/index.ts", {
      then: undefined, // Dynamic import promises inspect the module namespace for a then method.
      syncNewsFromNotion: async () => {
        calls.push("news");
        return { ran: false };
      },
      prepareNewsPhoto: () => {},
      backfillNewsPhoto: () => {},
      publishScheduledNews: async () => calls.push("publish"),
      recoverMediaJobs: async () => calls.push("recover"),
      runAccountPurgeBatch: async () => calls.push("purge"),
      createClerkClient: () => ({}),
      collectH5pDrafts: async () => calls.push("drafts"),
    })
  ).default;
  for (const [cron, expected] of [
    ["0 10 * * 1", ["news"]],
    ["*/30 4-9 * * 1", ["news"]],
    ["*/15 * * * *", ["drafts", "publish", "purge", "recover"]],
    ["0 0 * * *", []],
  ]) {
    const work = [];
    calls.length = 0;
    await worker.scheduled(
      { cron },
      { DB: {}, BUCKET: {}, NOTION_TOKEN: "fixture", CLERK_SECRET_KEY: "fixture" },
      { waitUntil: (job) => work.push(job) },
    );
    await Promise.all(work);
    assert.deepEqual(calls.sort(), expected, cron);
  }
});
