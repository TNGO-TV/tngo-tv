import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";
const output = await build({
  plugins: [fixtureLoggerPlugin],
  entryPoints: ["worker/owner-backup.ts"],
  bundle: true,
  format: "esm",
  platform: "node",
  write: false,
});
const { ownerBackup } = await import(
  "data:text/javascript;base64," + Buffer.from(output.outputFiles[0].text).toString("base64")
);
const token = "7".repeat(64);
const settings = () => ({
  TNGO_BACKUP_ENABLED: "true",
  TNGO_BACKUP_SHA256: createHash("sha256").update(token).digest("hex"),
  TNGO_BACKUP_UNTIL: String(Date.now() + 600000),
});
const request = (action, headers = {}, params = {}) =>
  new Request("https://fixture.invalid/api/internal/owner-backup", {
    method: "POST",
    headers: { "x-owner-backup-token": token, ...headers },
    body: JSON.stringify({ action, ...params }),
  });
function binding(sqlite) {
  const result = {
    prepare(sql) {
      assert.ok(Buffer.byteLength(sql) <= 100000);
      let values = [];
      return {
        bind(...args) {
          values = args;
          return this;
        },
        async all() {
          return { success: true, results: sqlite.prepare(sql).all(...values) };
        },
      };
    },
    async batch(queries) {
      sqlite.exec("BEGIN");
      try {
        const values = await Promise.all(queries.map((q) => q.all()));
        sqlite.exec("COMMIT");
        return values;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    withSession() {
      return result;
    },
  };
  return result;
}
test("TNGO backup is disabled, expiring and rejects browser or wrong credentials", async () => {
  for (const env of [
    {},
    { ...settings(), TNGO_BACKUP_ENABLED: "false" },
    { ...settings(), TNGO_BACKUP_UNTIL: "0" },
    { ...settings(), TNGO_BACKUP_UNTIL: String(Date.now() + 7200000) },
  ])
    assert.equal((await ownerBackup(request("database"), env)).status, 404);
  for (const headers of [
    { origin: "https://fixture.invalid" },
    { "x-owner-backup-token": "8".repeat(64) },
  ])
    assert.equal((await ownerBackup(request("runtime", headers), settings())).status, 404);
  assert.equal(await ownerBackup(new Request("https://fixture.invalid/normal"), {}), null);
  assert.equal((await ownerBackup(request("x".repeat(9000)), settings())).status, 413);
});
test("TNGO snapshot preserves wide-schema typed values and row identifiers", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE edge(n INTEGER,r REAL,b BLOB,t TEXT,g TEXT GENERATED ALWAYS AS(t||'!') STORED);INSERT INTO edge(rowid,n,r,b,t) VALUES(771,9223372036854775807,1.2345678901234567,X'00FF','雪')",
  );
  for (let i = 0; i < 30; i++)
    db.exec(
      "CREATE TABLE wide" +
        i +
        "(" +
        Array.from({ length: 45 }, (_, j) => "c" + j + " TEXT").join(",") +
        ")",
    );
  const response = await ownerBackup(request("database"), { ...settings(), DB: binding(db) });
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.equal(snapshot.tables.length, 31);
  const edge = snapshot.tables.find((t) => t.name === "edge");
  assert.equal(edge.rowid, "rowid");
  assert.deepEqual(edge.rows[0][0], ["integer", "771"]);
  assert.deepEqual(edge.rows[0][1], ["integer", "9223372036854775807"]);
  assert.deepEqual(edge.rows[0][3], ["blob", "00FF"]);
  assert.equal(edge.rows[0][5][1], "雪!");
  db.close();
});
test("TNGO backup rejects runtime and keeps configuration values out of responses", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const configuration = {
    TRIGGER_SESSION_SECRET: "canary-trigger-session-secret",
    STRIPE_TEST_SECRET_KEY: "canary-stripe-secret",
    UNRELATED_INTERNAL_SECRET: "canary-unrelated-secret",
  };
  const env = {
    ...settings(),
    ...configuration,
    DB: binding(db),
    BUCKET: {
      list: async () => ({ objects: [], truncated: false }),
      get: async () => ({ body: "backup", size: 6, version: "v1", etag: "etag" }),
    },
  };
  for (const action of ["runtime", "health", "database", "objects", "object"]) {
    const response = await ownerBackup(
      request(action, {}, { key: "fixture", version: "v1", etag: "etag" }),
      env,
    );
    const body = await response.text();
    assert.equal(response.status, action === "runtime" ? 400 : 200, action);
    for (const secret of Object.values(configuration)) {
      assert.ok(!body.includes(secret), action + " response body");
      assert.ok(
        !JSON.stringify([...response.headers]).includes(secret),
        action + " response headers",
      );
    }
    if (action === "runtime") {
      assert.deepEqual(JSON.parse(body), { error: "Unknown backup action" });
      assert.match(response.headers.get("cache-control"), /no-store/);
    }
  }
});
test("TNGO backup rejects changed object versions", async () => {
  const env = {
    ...settings(),
    BUCKET: { get: async () => ({ version: "changed", body: new ReadableStream() }) },
  };
  const response = await ownerBackup(
    request("object", {}, { key: "fixture", etag: "old", version: "old" }),
    env,
  );
  assert.equal(response.status, 412);
});
test("TNGO snapshot captures the Search index as schema only and restore rebuilds it", async () => {
  const { spawnSync } = await import("node:child_process");
  const { mkdtempSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { readFileSync } = await import("node:fs");
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE tngo_search_documents(id TEXT PRIMARY KEY,kind TEXT NOT NULL,target_id TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL)",
  );
  // The real Search index and its sync triggers, exactly as migration 0142 creates them.
  const migration = readFileSync("drizzle/0142_search_fts.sql", "utf8");
  db.exec(
    migration.slice(migration.indexOf("CREATE VIRTUAL TABLE"), migration.indexOf("CREATE VIEW")),
  );
  db.exec(
    "INSERT INTO tngo_search_documents VALUES('brand:1','brands','1','POF USA','rifles'),('news:x','news','x','Range day','précision')",
  );
  const response = await ownerBackup(request("database"), { ...settings(), DB: binding(db) });
  assert.equal(response.status, 200);
  const snapshot = await response.json();
  assert.deepEqual(snapshot.derived_indexes, [
    { name: "tngo_search_fts", content: "tngo_search_documents" },
  ]);
  assert.ok(
    snapshot.schema.some((s) => s.name === "tngo_search_fts"),
    "index schema is kept for restore",
  );
  assert.deepEqual(
    snapshot.tables.map((t) => t.name).filter((n) => n.startsWith("tngo_search_fts")),
    [],
    "derived index rows are not exported",
  );
  const dir = mkdtempSync(join(tmpdir(), "tngo-restore-"));
  try {
    writeFileSync(join(dir, "snapshot.json"), JSON.stringify(snapshot));
    const script = `import importlib.util,json,pathlib,sqlite3,sys
spec=importlib.util.spec_from_file_location('recovery','scripts/capture-owner-recovery.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
target=pathlib.Path(sys.argv[1])/'restored.db';m.restore_database(json.load(open(pathlib.Path(sys.argv[1])/'snapshot.json')),target)
c=sqlite3.connect(target);print(json.dumps([r[0] for r in c.execute("SELECT d.id FROM tngo_search_fts f JOIN tngo_search_documents d ON d.rowid=f.rowid WHERE tngo_search_fts MATCH 'precision OR rifles' ORDER BY d.id")]))`;
    const run = spawnSync("python3", ["-I", "-c", script, dir], {
      encoding: "utf8",
      cwd: process.cwd(),
    });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), ["brand:1", "news:x"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    db.close();
  }
});
test("TNGO snapshot still refuses virtual tables that hold their own data", async () => {
  for (const sql of [
    "CREATE VIRTUAL TABLE notes USING fts5(body)",
    "CREATE TABLE src(x);CREATE VIRTUAL TABLE r USING rtree(id,a,b)",
  ]) {
    const db = new DatabaseSync(":memory:");
    db.exec(sql);
    assert.equal(
      (await ownerBackup(request("database"), { ...settings(), DB: binding(db) })).status,
      422,
    );
    db.close();
  }
});

test("owner database pages traverse more than 20,000 rows and 8 MiB without truncation", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("CREATE TABLE records(id INTEGER PRIMARY KEY, body TEXT); BEGIN");
  const add = db.prepare("INSERT INTO records VALUES(?,?)");
  for (let i = 1; i <= 21001; i++) add.run(i, "neutral ".repeat(60));
  db.exec("COMMIT");
  const env = { ...settings(), DB: binding(db) };
  let cursor,
    rows = 0,
    bytes = 0,
    pages = 0;
  do {
    const response = await ownerBackup(request("database", {}, { cursor }), env);
    assert.equal(response.status, 200);
    const text = await response.text();
    bytes += Buffer.byteLength(text);
    const page = JSON.parse(text);
    assert.equal(page.format, "sqlite-typed-cells-v3-pages");
    assert.equal(page.complete, page.next_cursor === null);
    assert.match(page.consistency, /sequential/);
    for (const row of page.tables[0].rows) assert.equal(row[0][1], String(++rows));
    cursor = page.next_cursor;
    assert.ok(++pages < 200);
  } while (cursor);
  assert.equal(rows, 21001);
  assert.ok(bytes > 8 * 1024 * 1024);
});

test("owner database cursors fail closed after schema or row-count changes", async (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(
    "CREATE TABLE records(id INTEGER PRIMARY KEY); WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<300) INSERT INTO records SELECT n FROM seq",
  );
  const env = { ...settings(), DB: binding(db) };
  const first = await (await ownerBackup(request("database"), env)).json();
  assert.ok(first.next_cursor);
  db.exec("DELETE FROM records WHERE id=300");
  assert.equal(
    (await ownerBackup(request("database", {}, { cursor: first.next_cursor }), env)).status,
    409,
  );
  assert.equal(
    (await ownerBackup(request("database", {}, { cursor: "bad cursor" }), env)).status,
    400,
  );
});
