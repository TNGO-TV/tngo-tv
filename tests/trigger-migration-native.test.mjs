import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createWorker, scriptManifest } from "./support/miniflare.mjs";

test(
  "0247 then 0248 preserve financial rows and enforce bindings in native D1, including repeat and rollback",
  { timeout: 180000 },
  async (t) => {
    const state = await mkdtemp(join(tmpdir(), "tngo-trigger-0248-"));
    const runtime = createWorker(
      {
        manifest: scriptManifest(
          'export default {fetch(){return new Response("isolated migration");}}',
        ),
        env: { DB: { type: "d1", id: "trigger-0248" } },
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
        .filter((f) => /^\d{4}_.+\.sql$/.test(f) && Number(f.slice(0, 4)) < 247)
        .sort())
        raw.exec(await readFile("drizzle/" + name, "utf8"));
      raw.exec(
        "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
      );
      raw.exec(
        "INSERT INTO channels(id,organization_id,slug,name,channel_type) VALUES('follow-fixture','org_tngo','follow-fixture','Follow fixture','manufacturer')",
      );
      raw.exec(
        "INSERT INTO brand_channel_follows(channel_id,account_user_id) VALUES('follow-fixture','clerk:user_legacy')",
      );
      raw.exec(
        "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor,status) VALUES('preserved','advertising','clerk:user_legacy','Fixture',100,'paid')",
      );
      raw.exec(
        "INSERT INTO billing_payment_events(id,order_id,event_type,payload_sha256) VALUES('receipt','preserved','fixture',printf('%064d',0))",
      );
    } finally {
      raw.close();
    }
    const statements = async (file) =>
      (await readFile(file, "utf8"))
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);
    await db.batch(
      (await statements("drizzle/0247_zero_pii_operational_guard.sql")).map((s) => db.prepare(s)),
    );
    const before = await db.prepare("SELECT * FROM billing_orders ORDER BY id").all();
    const sql = await statements("drizzle/0248_trigger_billing_identity.sql");
    for (let repeat = 0; repeat < 2; repeat++) {
      await db.batch(sql.map((s) => db.prepare(s)));
      assert.deepEqual(
        (await db.prepare("SELECT * FROM billing_orders ORDER BY id").all()).results,
        before.results,
      );
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM brand_channel_follows WHERE account_user_id='clerk:user_legacy'",
          )
          .first("n"),
        1,
      );
      await db
        .prepare(
          "INSERT OR IGNORE INTO brand_channel_follows(channel_id,account_user_id) VALUES('follow-fixture','trigger:native')",
        )
        .run();
      assert.equal(
        await db
          .prepare(
            "SELECT count(*) n FROM brand_channel_follows WHERE account_user_id='trigger:native'",
          )
          .first("n"),
        1,
      );
      await assert.rejects(
        db
          .prepare(
            "INSERT INTO brand_channel_follows(channel_id,account_user_id) VALUES('follow-fixture','trigger:contact@fixture.invalid')",
          )
          .run(),
        /CHECK/,
      );
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
      await assert.rejects(
        db.prepare("UPDATE billing_orders SET amount_minor=1 WHERE id='preserved'").run(),
        /Immutable/,
      );
      await assert.rejects(
        db
          .prepare("UPDATE billing_payment_events SET event_type='changed' WHERE id='receipt'")
          .run(),
        /Immutable/,
      );
    }
    await db
      .prepare(
        "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor) VALUES('new','advertising','trigger:native','Fixture',100)",
      )
      .run();
    await assert.rejects(
      db.batch([...sql.map((s) => db.prepare(s)), db.prepare("SELECT json('forced rollback')")]),
    );
    assert.equal(
      (await db.prepare("SELECT account_user_id FROM billing_orders WHERE id='new'").first())
        .account_user_id,
      "trigger:native",
    );
    await db
      .prepare(
        "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) VALUES('invitations','fixture-invite','trigger:native','review:native')",
      )
      .run();
    await assert.rejects(
      db
        .prepare(
          "UPDATE account_identity_bindings SET account_user_id='trigger:other' WHERE record_id='fixture-invite'",
        )
        .run(),
      /IMMUTABLE/,
    );
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
  },
);
