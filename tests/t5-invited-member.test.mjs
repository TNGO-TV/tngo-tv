import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

test("two invited members complete local monthly checkout, assisted review, Social setup and Flare publication", async () => {
  await promisify(execFile)(process.execPath, ["tests/browser/t5-local-invitations.mjs"]);
});
