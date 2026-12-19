// Owns the entire local Worker lifecycle; no externally supplied target exists.
import assert from "node:assert/strict";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { startCheckerWorker } from "../../scripts/local-page-worker.mjs";
const entry = { route: "/studio" };
const worker = await startCheckerWorker(process.cwd(), [entry]);
const directory = ".sites-runtime/dashboard-load";
try {
  assert.equal(new URL(worker.origin).hostname, "127.0.0.1");
  const cookies = [];
  await worker.configure(
    { addCookies: (values) => cookies.push(...values), addInitScript() {} },
    entry,
  );
  await mkdir(directory, { recursive: true });
  await mkdir("artifacts/dashboard-hardening", { recursive: true });
  await writeFile(
    `${directory}/fixture.json`,
    JSON.stringify({
      kind: "tngo-disposable-checker",
      createdAt: Date.now(),
      origin: worker.origin,
      cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; "),
    }),
    { mode: 0o600 },
  );
  const status = await new Promise((resolve, reject) => {
    const child = spawn(process.env.TNGO_K6_BINARY ?? "k6", ["run", "ops/load/tngo-d1-smoke.js"], {
      stdio: "inherit",
      timeout: 60000,
    });
    child.on("error", reject);
    child.on("exit", resolve);
  });
  assert.equal(status, 0, "k6 smoke thresholds");
} finally {
  await rm(`${directory}/fixture.json`, { force: true });
  await worker.close();
}
