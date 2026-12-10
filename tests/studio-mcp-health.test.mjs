import assert from "node:assert/strict";
import test from "node:test";
import { readProcessingHealth } from "../tools/studio-mcp/health.mjs";

test("malformed Studio status is rejected before any job details are returned", async () => {
  let disposed = false;
  await assert.rejects(
    readProcessingHealth({
      get: async () => ({
        status: () => 200,
        ok: () => true,
        json: async () => ({ recovery: { heartbeat: "recent" }, jobs: { failed: -1 } }),
        dispose: async () => {
          disposed = true;
        },
      }),
    }),
    /invalid health response/,
  );
  assert.equal(disposed, true);
});
