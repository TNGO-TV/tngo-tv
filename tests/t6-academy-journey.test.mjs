import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

test("a new Academy course can be published, completed, certified and unpublished", async () => {
  await promisify(execFile)(process.execPath, ["tests/browser/t6-academy-run.mjs"]);
});
