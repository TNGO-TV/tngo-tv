import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

test("native Trigger invited member completes checkout and Social; unconfigured issuer deletion fails closed", async () => {
  await promisify(execFile)(process.execPath, ["tests/browser/t5-local-invitations.mjs"]);
});
