import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { backup, copySql } from "../ops/d1-backup/worker.mjs";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 3072 });

function source() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, note TEXT, size REAL, photo BLOB,
      loud TEXT GENERATED ALWAYS AS (upper(note)) VIRTUAL);
    CREATE TABLE "odd ""name" (id TEXT PRIMARY KEY, member INTEGER REFERENCES members(id));
    CREATE TABLE members_data (id TEXT);
    CREATE INDEX by_note ON members(note);
    CREATE VIRTUAL TABLE found USING fts5(note, content='members', content_rowid='id');
    CREATE TRIGGER added AFTER INSERT ON members BEGIN INSERT INTO found(rowid, note) VALUES (new.id, new.note); END;
    CREATE VIEW notes AS SELECT note FROM members;`);
  const add = db.prepare("INSERT INTO members (note, size, photo) VALUES (?, ?, ?)");
  add.run("private words; it's\nCOMMIT;", 0.1 + 0.2, new Uint8Array([0, 255, 7]));
  add.run(null, 9007199254740992, null);
  db.exec("INSERT INTO \"odd \"\"name\" VALUES ('a', 1); INSERT INTO members_data VALUES ('kept')");
  return db;
}

/** D1's batch over a real SQLite database. */
function fixture({ after = (answers) => answers } = {}) {
  const sqlite = source(),
    files = new Map();
  let batches = 0;
  const env = {
    DATABASE_NAME: "tngo-tv",
    PUBLIC_KEY: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    DB: {
      prepare: (sql) => sql,
      batch: async (statements) =>
        after(
          statements.map((sql) => ({
            results: sqlite.prepare(sql).all(),
            meta: { size_after: 1 },
          })),
          ++batches,
        ),
    },
    BACKUPS: {
      put: async (name, value) =>
        void files.set(name, typeof value === "string" ? value : Buffer.from(value)),
      get: async (name) => {
        const value = files.get(name);
        return value && { arrayBuffer: async () => new Uint8Array(value).buffer };
      },
    },
  };
  return { env, files, sqlite, run: () => backup(env, Date.UTC(2026, 11, 23, 9, 17)) };
}

test("the copy restores to the same rows, search index, triggers and generated columns", async () => {
  const { env, sqlite } = fixture();
  const { sql, tables, rows } = await copySql(env.DB);
  assert.deepEqual([tables, rows], [3, 5]); // Four rows and the AUTOINCREMENT counter.
  const restored = new DatabaseSync(":memory:");
  restored.exec(new TextDecoder().decode(sql));
  for (const query of [
    "SELECT * FROM members ORDER BY id",
    'SELECT * FROM "odd ""name"',
    "SELECT * FROM members_data",
    "SELECT * FROM sqlite_sequence",
    "SELECT rowid FROM found WHERE found MATCH 'private'",
    "SELECT type, name, sql FROM sqlite_schema WHERE name IN ('by_note','added','notes') ORDER BY name",
  ])
    assert.deepEqual(restored.prepare(query).all(), sqlite.prepare(query).all(), query);
});

test("a backup is encrypted, read back, and opens with the private key only", async (t) => {
  const f = fixture();
  const status = await f.run();
  assert.match(status.name, /^tngo-tv\/2026\/12\/23\/091700-[0-9a-f]{16}\.sql\.gz\.enc$/);
  const file = f.files.get(status.name);
  assert.ok(!file.includes("private words") && !file.includes("members"));
  assert.deepEqual(JSON.parse(f.files.get("status/latest.json")), status);
  if (spawnSync("python3", ["-c", "import cryptography"]).status !== 0)
    return t.diagnostic("Python's cryptography package is absent: opening was not checked here");
  const folder = mkdtempSync(join(tmpdir(), "tngo-backup-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const at = (name) => join(folder, name);
  writeFileSync(at("copy"), file);
  writeFileSync(at("key.pem"), privateKey.export({ type: "pkcs8", format: "pem" }));
  const open = (from, to) =>
    spawnSync("python3", ["ops/d1-backup/open.py", at(from), at("key.pem"), at(to)]).status;
  assert.equal(open("copy", "out.sql"), 0);
  assert.equal(
    readFileSync(at("out.sql"), "utf8"),
    new TextDecoder().decode((await copySql(f.env.DB)).sql),
  );
  // A changed copy never opens.
  const changed = Buffer.from(file);
  changed[changed.length - 1] ^= 1;
  writeFileSync(at("changed"), changed);
  assert.notEqual(open("changed", "bad.sql"), 0);
});

for (const [name, after, code] of [
  [
    "rows missing from an answer",
    (answers, batch) => (batch === 2 && answers[2].results.pop(), answers),
    "ROWS_MISSING",
  ],
  [
    "a table changed while copying",
    (answers, batch) => (batch === 2 && answers[0].results.pop(), answers),
    "SCHEMA_CHANGED_WHILE_COPYING",
  ],
  [
    "a database past the limit",
    (answers) => answers.map((answer) => ({ ...answer, meta: { size_after: 1e9 } })),
    "DATABASE_TOO_LARGE",
  ],
  [
    "a database error",
    () => {
      throw new Error("near 'private words'");
    },
    "UNEXPECTED",
  ],
])
  test(`${name} is a failed backup, recorded without data`, async () => {
    const f = fixture({ after });
    await assert.rejects(f.run(), { message: `Backup failed: ${code}` });
    assert.deepEqual([...f.files.keys()], ["status/latest.json"]);
    const status = JSON.parse(f.files.get("status/latest.json"));
    assert.deepEqual([status.ok, status.code], [false, code]);
  });

test("the stored file is checked against what was sent", async () => {
  const f = fixture();
  const get = f.env.BACKUPS.get;
  f.env.BACKUPS.get = async (name) => (f.files.set(name, Buffer.from("other")), get(name));
  await assert.rejects(f.run(), { message: "Backup failed: READ_BACK_DIFFERS" });
});
