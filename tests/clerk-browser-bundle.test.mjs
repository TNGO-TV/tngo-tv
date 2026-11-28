import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

test("the built browser bundle contains no server-only async-hooks dependency", async () => {
  const root = new URL("../dist/client/assets/", import.meta.url);
  const scripts = (await readdir(root)).filter((file) => file.endsWith(".js"));
  assert.ok(scripts.length > 0, "Run the production build before checking browser dependencies.");
  for (const file of scripts) {
    const code = await readFile(new URL(file, root), "utf8");
    assert.doesNotMatch(
      code,
      /node:async_hooks|\bAsyncLocalStorage\b/,
      `${file} would load server-only context code in the browser`,
    );
  }
});
