import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";

test("build emits the Worker with the expected local resource bindings", async () => {
  // Resource bindings and route code can live in separate emitted Worker modules.
  const server = new URL("../dist/server/", import.meta.url);
  const files = (await readdir(server, { recursive: true })).filter((file) => file.endsWith(".js"));
  const [worker, viteConfig, runtimeConfig] = await Promise.all([
    Promise.all(files.map((file) => readFile(new URL(file, server), "utf8"))).then((sources) =>
      sources.join("\n"),
    ),
    readFile(new URL("../vite.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../dist/server/wrangler.json", import.meta.url), "utf8"),
  ]);

  assert.match(worker, /cloudflare:workers/);
  assert.match(worker, /hardy-rifles/);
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
