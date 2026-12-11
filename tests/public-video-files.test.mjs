import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import test from "node:test";

test("public assets contain no directly addressable films", async () => {
  const paths = await readdir(new URL("../public/", import.meta.url), { recursive: true });
  assert.deepEqual(
    paths.filter((path) => /\.(mp4|mov|webm)$/i.test(path) && !path.startsWith("homepage/")),
    [],
  );
});
