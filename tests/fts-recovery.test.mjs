import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { build } from "esbuild";
import { createWorker, scriptManifest, textBindings } from "./support/miniflare.mjs";
import { fixtureLoggerPlugin } from "./support/fixture-logger.mjs";

// Recovery rehearsal only. No deployed settings, provider endpoints or credentials.
test(
  "frozen local D1 pages restore every cell and rebuild FTS after encrypted readback",
  { timeout: 180000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "tngo-fts-recovery-"));
    const token = randomBytes(32).toString("hex");
    const bundle = await build({
      stdin: {
        contents:
          'import { ownerBackup } from "./worker/owner-backup.ts"; export default { fetch: ownerBackup };',
        resolveDir: process.cwd(),
      },
      plugins: [fixtureLoggerPlugin],
      bundle: true,
      format: "esm",
      platform: "browser",
      write: false,
    });
    let outbound = 0;
    const runtime = createWorker(
      {
        manifest: scriptManifest(bundle.outputFiles[0].text),
        env: {
          DB: { type: "d1", id: "recovery" },
          ...textBindings({
            TNGO_BACKUP_ENABLED: "true",
            TNGO_BACKUP_SHA256: createHash("sha256").update(token).digest("hex"),
            TNGO_BACKUP_UNTIL: String(Date.now() + 600000),
          }),
        },
      },
      {
        cf: false,
        resourcePersistencePath: root,
        dev: {
          outboundService: {
            type: "fetcher",
            handler: () => {
              outbound++;
              return new Response(null, { status: 503 });
            },
          },
        },
      },
    );
    t.after(async () => {
      await runtime.dispose();
      await rm(root, { recursive: true, force: true });
    });
    const db = await runtime.getD1Database("DB");
    // Initialize local D1 storage before applying the repository migrations.
    await db.batch([db.prepare("SELECT 1")]);
    const sqliteFile = (await readdir(root, { recursive: true })).filter(
      (f) => f.endsWith(".sqlite") && !f.endsWith("metadata.sqlite"),
    );
    assert.equal(sqliteFile.length, 1);
    const sourcePath = join(root, sqliteFile[0]);
    const source = new DatabaseSync(sourcePath);
    const migrations = (await readdir("drizzle")).filter((f) => /^\d.*\.sql$/.test(f)).sort();
    const migrationHashes = [];
    try {
      source.exec("PRAGMA foreign_keys=ON");
      for (const name of migrations) {
        const sql = await readFile(join("drizzle", name), "utf8");
        source.exec(sql);
        migrationHashes.push([name, createHash("sha256").update(sql).digest("hex")]);
      }
    } finally {
      source.close();
    }
    const inserts = Array.from({ length: 300 }, (_, i) =>
      db
        .prepare(
          "INSERT INTO news_articles(slug,series,source_row_id,headline,blurb,edition_date,published_at,updated_at) VALUES(?, 'Recovery', ?, 'Neutral lighthouse', 'précision; coast', '2026-01-01', '2026-01-01', '2026-01-01')",
        )
        .bind(`recovery-${String(i).padStart(3, "0")}`, `recovery-source-${i}`),
    );
    await db.batch(inserts);
    assert.equal(
      await db
        .prepare("SELECT count(*) n FROM tngo_search_fts WHERE tngo_search_fts MATCH 'lighthouse'")
        .first("n"),
      300,
    );
    // No writer runs during this capture. That is a harness invariant, not a D1 snapshot guarantee.
    const page = async (cursor, credential = token) => {
      const response = await runtime.dispatchFetch(
        "http://local.invalid/api/internal/owner-backup",
        {
          method: "POST",
          headers: { "x-owner-backup-token": credential },
          body: JSON.stringify({ action: "database", cursor }),
        },
      );
      return {
        status: response.status,
        body: response.status === 200 ? await response.json() : await response.text(),
      };
    };
    assert.equal((await page(undefined, "invalid")).status, 404);
    // A cold Miniflare session creates _cf_METADATA on its first batched read.
    // The unchanged production guard rejects that capture; restart from page one.
    const cold = await page();
    assert.equal(cold.status, 409);
    assert.deepEqual(JSON.parse(cold.body), { error: "Schema changed during capture" });
    const first = await page();
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const snapshot = first.body;
    const seen = new Set();
    let pages = 1;
    while (snapshot.next_cursor) {
      assert.ok(!seen.has(snapshot.next_cursor));
      seen.add(snapshot.next_cursor);
      const next = await page(snapshot.next_cursor);
      assert.equal(next.status, 200, JSON.stringify(next.body));
      assert.equal(next.body.fingerprint, snapshot.fingerprint);
      assert.deepEqual(next.body.schema, snapshot.schema);
      assert.deepEqual(next.body.expected_rows, snapshot.expected_rows);
      for (let i = 0; i < snapshot.tables.length; i++) {
        assert.equal(next.body.tables[i].name, snapshot.tables[i].name);
        snapshot.tables[i].rows.push(...next.body.tables[i].rows);
      }
      snapshot.next_cursor = next.body.next_cursor;
      snapshot.complete = next.body.complete;
      pages++;
    }
    assert.ok(pages > 2);
    assert.equal(snapshot.complete, true);
    assert.deepEqual(
      snapshot.tables.map((table) => table.rows.length),
      snapshot.expected_rows,
    );
    assert.deepEqual(snapshot.derived_indexes, [
      { name: "tngo_search_fts", content: "tngo_search_documents" },
    ]);
    assert.ok(snapshot.tables.every((table) => !table.name.startsWith("tngo_search_fts")));
    await writeFile(join(root, "database.json"), JSON.stringify(snapshot));
    const restored = spawnSync(
      "python3",
      ["-I", "scripts/security/prove-fts-recovery.py", root, sourcePath],
      { encoding: "utf8", timeout: 60000 },
    );
    assert.equal(restored.status, 0, restored.stderr);
    const proof = JSON.parse(restored.stdout);

    // Demonstrate the exact limitation: same-count updates between pages keep the
    // fingerprint valid and can produce mixed generations. Never label this atomic.
    let cursor;
    let previous;
    let mixed;
    do {
      const current = await page(cursor);
      assert.equal(current.status, 200);
      const news = current.body.tables.find((table) => table.name === "news_articles");
      if (news.rows.length === 256) {
        previous = current.body;
        cursor = current.body.next_cursor;
        break;
      }
      cursor = current.body.next_cursor;
    } while (cursor);
    assert.ok(previous);
    await db
      .prepare("UPDATE news_articles SET headline='Changed coast' WHERE slug LIKE 'recovery-%'")
      .run();
    mixed = await page(cursor);
    assert.equal(mixed.status, 200);
    assert.equal(mixed.body.fingerprint, previous.fingerprint);
    const newsRows = mixed.body.tables.find((table) => table.name === "news_articles").rows;
    assert.equal(
      newsRows.length,
      snapshot.tables.find((table) => table.name === "news_articles").rows.length - 256,
    );
    assert.ok(JSON.stringify(previous.tables).includes("Neutral lighthouse"));
    assert.ok(JSON.stringify(newsRows).includes("Changed coast"));
    const closed = createWorker(
      { manifest: scriptManifest(bundle.outputFiles[0].text) },
      { cf: false },
    );
    try {
      const denied = await closed.dispatchFetch("http://local.invalid/api/internal/owner-backup", {
        method: "POST",
        headers: { "x-owner-backup-token": token },
        body: JSON.stringify({ action: "database" }),
      });
      assert.equal(denied.status, 404);
    } finally {
      await closed.dispose();
    }
    assert.equal(outbound, 0);
    const receipt = {
      ...proof,
      migrations: migrationHashes,
      pages,
      outbound_requests: outbound,
      local_d1: true,
      default_off_denied: true,
      cold_metadata_capture_rejected: true,
      migration_application: "node:sqlite on disposable Miniflare storage before reads",
      consistency: "frozen local fixture only; sequential pages are not atomic",
      same_count_update_mixed_generations_demonstrated: true,
      hosted_snapshot_verified: false,
    };
    if (process.env.TNGO_FTS_PROOF_RECEIPT)
      await writeFile(process.env.TNGO_FTS_PROOF_RECEIPT, JSON.stringify(receipt, null, 2) + "\n");
    t.diagnostic(
      JSON.stringify({
        ...proof,
        table_rows: undefined,
        migrations: migrations.length,
        pages,
        outbound_requests: outbound,
        hosted_snapshot_verified: false,
      }),
    );
  },
);
