import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const ROOT = process.cwd();

function readMigrations() {
  const journal = JSON.parse(
    fs.readFileSync(path.join(ROOT, "drizzle/meta/_journal.json"), "utf8"),
  );
  return journal.entries.map((entry) =>
    fs.readFileSync(path.join(ROOT, "drizzle", `${entry.tag}.sql`), "utf8"),
  );
}

function collectSourceFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...collectSourceFiles(full));
    else if (/\.(ts|tsx|js|mjs|cjs)$/.test(entry.name)) results.push(full);
  }
  return results;
}

test("PH2: migrations drop the unused outbox_events table", () => {
  const db = new DatabaseSync(":memory:");
  try {
    for (const sql of readMigrations()) db.exec(sql);
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='outbox_events'")
      .get();
    assert.equal(table, undefined, "outbox_events table should be dropped by 0230");
  } finally {
    db.close();
  }
});

test("PH2: runtime source code does not read or write outbox_events", () => {
  const offenders = [];
  for (const rootDir of ["app", "lib", "worker"]) {
    for (const file of collectSourceFiles(path.join(ROOT, rootDir))) {
      const content = fs.readFileSync(file, "utf8");
      if (/\boutbox_events\b/.test(content)) {
        offenders.push(path.relative(ROOT, file));
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test("Studio setup no longer promises a downstream-work queue", () => {
  const setup = fs.readFileSync(path.join(ROOT, "app/studio/page.tsx"), "utf8");
  assert.doesNotMatch(setup, /downstream[- ]work queue/i);
});
