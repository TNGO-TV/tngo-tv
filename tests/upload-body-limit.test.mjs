import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// vinext refuses any multipart POST over experimental.serverActions.bodySizeLimit with a plain
// 413 before route handlers run (default 1 MB). Brand artwork, Flares and News photos are larger.
test("multipart uploads up to the largest route cap reach their route handlers", () => {
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const match = config.match(/bodySizeLimit:\s*"(\d+)mb"/);
  assert.ok(match, "next.config.ts sets experimental.serverActions.bodySizeLimit in mb");
  const limit = Number(match[1]) * 1024 * 1024;
  const largestArtworkForm = 10 * 1024 * 1024 + 512 * 1024;
  const largestNewsForm = 2 * 25 * 1024 * 1024 + 2 * 1024 * 1024;
  assert.ok(limit >= largestArtworkForm);
  assert.ok(limit >= largestNewsForm);
  assert.ok(!/"use server"/.test(config));
});
