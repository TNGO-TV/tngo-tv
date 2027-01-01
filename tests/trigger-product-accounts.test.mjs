import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";

test(
  "0259 admits only Trigger accounts and preserves erasure records with atomic rollback",
  { timeout: 180000 },
  async (t) => {
    const state = await mkdtemp(join(tmpdir(), "tngo-trigger-0259-"));
    const runtime = createWorker(
      {
        manifest: scriptManifest(
          'export default {fetch(){return new Response("isolated migration");}}',
        ),
        env: { DB: { type: "d1", id: "trigger-0259" } },
      },
      { cf: false, resourcePersistencePath: state },
    );
    t.after(async () => {
      try {
        await runtime.dispose();
      } finally {
        await rm(state, { recursive: true, force: true });
      }
    });
    const db = await runtime.getD1Database("DB");
    await db.prepare("CREATE TABLE native_fixture(id INTEGER)").run();
    const file = (await readdir(state, { recursive: true })).find(
      (name) => name.endsWith(".sqlite") && !name.endsWith("metadata.sqlite"),
    );
    assert.ok(file);
    const raw = new DatabaseSync(join(state, file));
    try {
      raw.exec("PRAGMA foreign_keys=ON");
      for (const name of (await readdir("drizzle"))
        .filter((f) => /^\d{4}_.+\.sql$/.test(f) && Number(f.slice(0, 4)) < 259)
        .sort())
        raw.exec(await readFile("drizzle/" + name, "utf8"));
      raw.exec(
        "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after,clerk_deleted_at) VALUES('trigger:existing','','2026-01-01','2026-01-31','2026-01-02')",
      );
    } finally {
      raw.close();
    }
    const sql = (await readFile("drizzle/0259_trigger_product_accounts.sql", "utf8"))
      .split("--> statement-breakpoint")
      .map((x) => x.trim())
      .filter(Boolean);
    const migration = () => sql.map((x) => db.prepare(x));
    const cart = (subject) =>
      db
        .prepare(
          "INSERT INTO merchandise_carts(account_user_id,lines_json,version,updated_at) VALUES(?,'[]',1,CURRENT_TIMESTAMP)",
        )
        .bind(subject)
        .run();
    const count = async () =>
      (await db.prepare("SELECT COUNT(*) n FROM merchandise_carts").first()).n;
    await cart("clerk:user_fixture");
    await assert.rejects(db.batch(migration()), /malformed JSON/i);
    assert.equal(await count(), 1);
    await db.prepare("DELETE FROM merchandise_carts").run();
    await assert.rejects(
      db.batch([...migration(), db.prepare("SELECT json('rollback')")]),
      /malformed JSON/i,
    );
    await cart("clerk:user_fixture");
    await db.prepare("DELETE FROM merchandise_carts").run();
    await db.batch(migration());
    for (const id of ["clerk:user_fixture", "trigger:bad email", "trigger:"])
      await assert.rejects(cart(id), /CHECK constraint/i);
    await cart("trigger:real-fixture");
    assert.equal(await count(), 1);
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
    assert.equal(
      (
        await db
          .prepare(
            "SELECT clerk_deleted_at FROM account_deletions WHERE account_user_id='trigger:existing'",
          )
          .first()
      ).clerk_deleted_at,
      "2026-01-02",
    );
  },
);
