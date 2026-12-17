import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

// The success response is a mock of the native API contract, NOT evidence that
// a hosted export succeeded. The API documents sqlite3_cli_only for virtual tables.
test(
  "native export HTTP contract and full 0242 SQL recovery with real encryption",
  { timeout: 180000 },
  () => {
    const root = mkdtempSync(join(tmpdir(), "tngo-native-export-"));
    const source = new DatabaseSync(join(root, "source.sqlite"));
    try {
      source.exec("PRAGMA foreign_keys=ON");
      const migrations = readdirSync("drizzle")
        .filter((name) => /^\d.*\.sql$/.test(name))
        .sort();
      assert.ok(migrations.includes("0242_account_redaction_and_catalogue.sql"));
      for (const migration of migrations)
        source.exec(readFileSync(join("drizzle", migration), "utf8"));
      source.exec(
        "INSERT INTO news_articles(slug,series,source_row_id,headline,blurb,edition_date,published_at,updated_at) VALUES('native-recovery','Recovery','native-recovery','Neutral lighthouse','précision; coast','2026-01-01','2026-01-01','2026-01-01')",
      );
      source.close();
      const result = spawnSync(
        "python3",
        ["-I", "scripts/security/test_d1_native_export.py", root],
        { encoding: "utf8", timeout: 120000 },
      );
      assert.equal(result.status, 0, result.stderr + result.stdout);
    } finally {
      if (source.isOpen) source.close();
      rmSync(root, { recursive: true, force: true });
    }
  },
);
