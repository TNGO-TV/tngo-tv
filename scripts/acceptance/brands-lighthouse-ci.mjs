/** Disposable local Worker/D1 only. No deployment, provider keys or public media fixtures. */
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { mkdtemp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { DatabaseSync } from "node:sqlite";

assert.equal(process.version, "v22.23.4", "Use the pinned Node version");
const root = resolve(import.meta.dirname, "../..");
const config = join(root, "dist/server/wrangler.json");
const settings = JSON.parse(await readFile(config, "utf8"));
assert.equal(settings.d1_databases.length, 1);
assert.equal(settings.d1_databases[0].database_id, "00000000-0000-4000-8000-000000000000", "Only generated local bindings are allowed");
assert.deepEqual(settings.vars, {}, "No hosted variables in the audit");
const state = await mkdtemp(join(tmpdir(), "tngo-brands-lighthouse-"));
const evidence = resolve(process.env.TNGO_BRANDS_EVIDENCE || join(root, "artifacts/brands-lighthouse"));
await mkdir(evidence, { recursive: true });
const env = { ...process.env, XDG_CONFIG_HOME: join(state, "config"), WRANGLER_SEND_METRICS: "false", WRANGLER_LOG_PATH: join(evidence, "wrangler.log") };
const wrangler = join(root, "node_modules/wrangler/bin/wrangler.js");
let server;
const log = createWriteStream(join(evidence, "preview.log"));
try {
  execFileSync(process.execPath, [wrangler, "d1", "execute", "DB", "--local", "--config", config, "--persist-to", state, "--command", "CREATE TABLE brands_audit_local_identity (id INTEGER)"], { cwd: root, env, stdio: "pipe" });
  const directory = join(state, "v3/d1/miniflare-D1DatabaseObject");
  // Wrangler also creates an internal SQLite database. Identify only our binding.
  const files = (await readdir(directory)).filter(file => file.endsWith(".sqlite")).filter(file => {
    const candidate = new DatabaseSync(join(directory, file), { readOnly: true });
    try { return Boolean(candidate.prepare("SELECT name FROM sqlite_master WHERE name='brands_audit_local_identity'").get()); }
    finally { candidate.close(); }
  });
  assert.equal(files.length, 1, "Exactly one disposable local D1 database");
  const db = new DatabaseSync(join(directory, files[0]));
  try {
    db.exec("DROP TABLE brands_audit_local_identity");
    db.exec("PRAGMA foreign_keys=ON");
    for (const name of (await readdir(join(root, "drizzle"))).filter(file => /^\d.*\.sql$/.test(file)).sort()) {
      db.exec(await readFile(join(root, "drizzle", name), "utf8"));
      // Existing platform identity is required before the repository's brand migrations.
      if (name.startsWith("0000_")) db.prepare("INSERT INTO organizations (id,slug,name,kind) VALUES (?,?,?,?)").run("org_tngo", "tngo", "TNGO", "platform");
    }
    assert.ok(db.prepare("SELECT count(*) AS count FROM channels WHERE organization_id='org_tngo' AND channel_type='manufacturer' AND verification_status='verified' AND publishing_status='active'").get().count >= 4);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  } finally { db.close(); }
  server = spawn(process.execPath, [wrangler, "dev", "--local", "--config", config, "--persist-to", state, "--ip", "127.0.0.1", "--port", "5197"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.pipe(log); server.stderr.pipe(log);
  const origin = "http://127.0.0.1:5197";
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (server.exitCode !== null) throw new Error("Local Worker exited; see preview.log");
    try {
      const response = await fetch(origin + "/brands/pof-usa", { signal: AbortSignal.timeout(2000) });
      const html = await response.text();
      if (response.ok && html.includes("POF USA")) { ready = true; break; }
    } catch { /* Startup only, bounded below. */ }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.ok(ready, "Local Worker must serve a real brand before auditing");
  const audit = spawn(process.execPath, [join(root, "scripts/acceptance/brands-lighthouse.mjs")], { cwd: root, env: { ...env, TNGO_BRANDS_PREVIEW: origin, TNGO_BRANDS_EVIDENCE: evidence }, stdio: "inherit" });
  const [code] = await once(audit, "exit");
  assert.equal(code, 0, "Brands Lighthouse gate failed; inspect the uploaded reports");
} finally {
  if (server && server.exitCode === null) {
    const stopped = once(server, "exit");
    server.kill("SIGTERM");
    const timer = setTimeout(() => server.kill("SIGKILL"), 10000);
    await stopped; clearTimeout(timer);
  }
  log.end();
  await rm(state, { recursive: true, force: true });
}
