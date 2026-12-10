import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

test("invited member goes from local checkout through Social, settings, deletion and D1 erasure", async () => {
  await promisify(execFile)(process.execPath, ["tests/browser/t5-local-invitations.mjs"]);
});
