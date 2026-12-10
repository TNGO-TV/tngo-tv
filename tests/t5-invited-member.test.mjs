import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

test("invited members complete local checkout, assisted review, Social publishing, messaging and moderation", async () => {
  await promisify(execFile)(process.execPath, ["tests/browser/t5-local-invitations.mjs"]);
});
