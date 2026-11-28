import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// vinext splits route code into modules imported by the Worker entry.
async function workerContains(entry, text) {
  const pending = [entry];
  const visited = new Set();
  while (pending.length) {
    const url = pending.pop();
    if (visited.has(url.href)) continue;
    visited.add(url.href);
    const source = await readFile(url, "utf8");
    if (source.includes(text)) return true;
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (fileName.startsWith(".") && fileName.endsWith(".js"))
        pending.push(new URL(fileName, url));
    }
  }
  return false;
}

test("build emits the Worker with the expected local resource bindings", async () => {
  const [worker, viteConfig, runtimeConfig] = await Promise.all([
    readFile(new URL("../dist/server/index.js", import.meta.url), "utf8"),
    readFile(new URL("../vite.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../dist/server/wrangler.json", import.meta.url), "utf8"),
  ]);

  assert.match(worker, /cloudflare:workers/);
  assert.ok(
    await workerContains(new URL("../dist/server/index.js", import.meta.url), "hardy-rifles"),
  );
  assert.match(viteConfig, /sites\(\)/);
  assert.match(viteConfig, /cloudflare\(/);
  const config = JSON.parse(runtimeConfig);
  assert.deepEqual(
    config.d1_databases.map((db) => db.binding),
    ["DB"],
  );
  assert.equal(config.d1_databases[0].database_id, "00000000-0000-4000-8000-000000000000");
  assert.deepEqual(
    config.r2_buckets.map((bucket) => bucket.binding),
    ["BUCKET"],
  );
  assert.equal(config.assets.binding, "ASSETS");
  assert.equal(config.images.binding, "IMAGES");
});
