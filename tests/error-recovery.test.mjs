import assert from "node:assert/strict";
import test from "node:test";
import { load } from "./helpers/studios-fixture.mjs";

// A tab opened before a release fails on its next click (its old code is gone). The error page
// reloads once to pick up the new release, but never twice for the same page within a minute.
test("error pages reload once after a release, never in a loop", async () => {
  const { shouldReloadOnce } = await load("app/error-recovery.ts", {});
  const now = 1_000_000;
  assert.equal(shouldReloadOnce("/", now, null), true);
  assert.equal(shouldReloadOnce("/", now, JSON.stringify({ path: "/", at: now - 5_000 })), false);
  assert.equal(shouldReloadOnce("/", now, JSON.stringify({ path: "/", at: now - 120_000 })), true);
  assert.equal(
    shouldReloadOnce("/watch", now, JSON.stringify({ path: "/", at: now - 5_000 })),
    true,
  );
  assert.equal(shouldReloadOnce("/", now, "not json"), true);
});
