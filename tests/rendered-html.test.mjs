import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("build emits the deployable Sites worker with preview integration", async () => {
  const [worker, viteConfig, hostingConfig] = await Promise.all([
    readFile(new URL("../dist/server/index.js", import.meta.url), "utf8"),
    readFile(new URL("../vite.config.ts", import.meta.url), "utf8"),
    readFile(new URL("../dist/.openai/hosting.json", import.meta.url), "utf8"),
  ]);

  assert.match(worker, /cloudflare:workers/);
  assert.match(worker, /hardy-rifles/);
  assert.match(viteConfig, /sites\(\)/);
  assert.match(viteConfig, /cloudflare\(/);
  assert.equal(JSON.parse(hostingConfig).project_id, "appgprj_6a8c3d1418188191a3467d4d3b44d2b5");
});
