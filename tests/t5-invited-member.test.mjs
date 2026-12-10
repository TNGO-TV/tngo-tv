import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

test("two fresh invited members complete local sign-up and reach plan selection", async () => {
  await promisify(execFile)(process.execPath, ["tests/browser/t5-local-invitations.mjs"]);
});
