import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";

test("the release omits the retired file scripts/generate-v11-media-manifest.mjs", async () => {
  await assert.rejects(readFile(new URL("../scripts/generate-v11-media-manifest.mjs", import.meta.url)), { code: "ENOENT" });
});
