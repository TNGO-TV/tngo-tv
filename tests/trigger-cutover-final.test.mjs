import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const migration = readFileSync("drizzle/0248_trigger_billing_identity.sql", "utf8");
const billingTables = [
  "billing_availability",
  "billing_orders",
  "billing_payment_events",
  "billing_connect_accounts",
  "billing_settlements",
];
test("0248 preserves populated billing, immutable guards, foreign keys and repeatability", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("PRAGMA foreign_keys=ON");
    for (const file of readdirSync("drizzle")
      .filter((f) => /^\d{4}_.+\.sql$/.test(f) && !f.startsWith("0248_") && f < "0259_")
      .sort())
      db.exec(readFileSync("drizzle/" + file, "utf8"));
    db.exec(`INSERT INTO billing_availability(id,instructor_account_user_id,title,starts_at,ends_at,amount_minor) VALUES('slot','clerk:user_teacher','Lesson','2099-01-01T10:00:00Z','2099-01-01T11:00:00Z',12000);
      INSERT INTO billing_orders(id,kind,account_user_id,beneficiary_account_user_id,slot_id,title,amount_minor,status) VALUES('order','booking','clerk:user_member','clerk:user_teacher','slot','Lesson',12000,'paid');
      INSERT INTO billing_payment_events(id,order_id,event_type,payload_sha256) VALUES('event','order','fixture',printf('%064d',0));
      INSERT INTO billing_connect_accounts(account_user_id,stripe_account_id) VALUES('clerk:user_teacher','acct_fixture');
      INSERT INTO billing_settlements(id,order_id,account_user_id,amount_minor) VALUES('settlement','order','clerk:user_teacher',9840);`);
    const rows = () =>
      Object.fromEntries(
        billingTables.map((table) => [
          table,
          db.prepare(`SELECT * FROM ${table} ORDER BY 1`).all(),
        ]),
      );
    const before = rows();
    for (let run = 0; run < 2; run++) {
      db.exec("BEGIN");
      db.exec(migration);
      db.exec("COMMIT");
      assert.deepEqual(rows(), before);
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
      assert.throws(
        () => db.exec("UPDATE billing_orders SET amount_minor=1 WHERE id='order'"),
        /Immutable/,
      );
      assert.throws(
        () => db.exec("UPDATE billing_payment_events SET event_type='changed'"),
        /Immutable/,
      );
      assert.throws(
        () =>
          db.exec(
            "INSERT INTO billing_connect_accounts(account_user_id,stripe_account_id) VALUES('trigger:bad email','acct_bad')",
          ),
        /CHECK/,
      );
      assert.throws(
        () =>
          db.exec(
            "INSERT INTO billing_payment_events(id,order_id,event_type,payload_sha256) VALUES('bad','missing','fixture',printf('%064d',0))",
          ),
        /FOREIGN KEY/,
      );
    }
    db.exec(
      "INSERT INTO billing_connect_accounts(account_user_id,stripe_account_id) VALUES('trigger:opaque.member-1','acct_trigger')",
    );
    db.exec(
      "INSERT INTO billing_orders(id,kind,account_user_id,title,amount_minor) VALUES('trigger-order','advertising','trigger:opaque.member-1','Placement',100)",
    );
    db.exec(migration);
    assert.equal(
      db.prepare("SELECT account_user_id FROM billing_orders WHERE id='trigger-order'").get()
        .account_user_id,
      "trigger:opaque.member-1",
    );
  } finally {
    db.close();
  }
});

test("Turnstile manual redirect refusal preserves token, host and action verification", async () => {
  const old = process.env.TURNSTILE_SECRET_KEY;
  process.env.TURNSTILE_SECRET_KEY = "isolated-fixture-secret";
  try {
    let response = { success: true, hostname: "tngo.tv", action: "instructor_application" },
      status = 200,
      calls = 0;
    const service = await loadD1Module("lib/server/turnstile.ts", {
      logError: () => {},
      fetch: async (url, init) => {
        calls++;
        assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
        assert.equal(init.redirect, "manual");
        assert.equal(init.body.get("response"), "isolated-token");
        return Response.json(response, { status });
      },
    });
    const request = () =>
      new Request("https://tngo.tv/api/academy/instructor-applications", {
        method: "POST",
        headers: { "cf-turnstile-response": "isolated-token" },
      });
    assert.equal(await service.verifyTurnstile(request(), "instructor_application"), null);
    for (const wrong of [
      { ...response, success: false },
      { ...response, hostname: "other.invalid" },
      { ...response, action: "other" },
    ]) {
      response = wrong;
      assert.equal(
        (await service.verifyTurnstile(request(), "instructor_application")).status,
        403,
      );
    }
    status = 302;
    assert.equal((await service.verifyTurnstile(request(), "instructor_application")).status, 403);
    const count = calls;
    assert.equal(
      (
        await service.verifyTurnstile(
          new Request("https://tngo.tv/api/academy/instructor-applications"),
          "instructor_application",
        )
      ).status,
      403,
    );
    assert.equal(calls, count);
  } finally {
    if (old === undefined) delete process.env.TURNSTILE_SECRET_KEY;
    else process.env.TURNSTILE_SECRET_KEY = old;
  }
});

test("vault failure and missing issuer ACK cannot enable purge; retry retains deadline and isolates accounts", async (t) => {
  const f = await d1Fixture(t);
  const deletion = await loadD1Module("lib/server/account-deletion.ts", {
    logError: () => {},
    eraseSocialAccount: async () => {},
    eraseSocialChats: async () => {},
  });
  const auth = await loadD1Module("lib/server/trigger-web-auth.ts", { logError: () => {} });
  const accountUserId = "trigger:delete-one",
    user = { accountUserId, email: "" };
  let issuerCalls = 0,
    vaultCalls = 0,
    timeout = false;
  const env = {};
  const fetch = async () => {
    vaultCalls++;
    if (timeout) throw new DOMException("Timed out", "AbortError");
    return new Response(null, { status: 204 });
  };
  const erase = (id) => auth.completeTriggerAccountErasure(env, id, fetch);
  const first = await deletion.requestAccountDeletion(f.db, user, erase);
  assert.equal(first.pending, true);
  assert.equal(vaultCalls, 0);
  const deadline = first.purgeAfter;
  const marker = () =>
    f.raw
      .prepare("SELECT clerk_deleted_at FROM account_deletions WHERE account_user_id=?")
      .get(accountUserId).clerk_deleted_at;
  assert.equal(marker(), null);
  env.TNGO_VAULT_URL = "https://vault.fixture.invalid";
  env.TNGO_VAULT_INGEST_TOKEN = "isolated-fixture";
  timeout = true;
  assert.equal((await deletion.requestAccountDeletion(f.db, user, erase)).pending, true);
  timeout = false;
  assert.equal((await deletion.requestAccountDeletion(f.db, user, erase)).pending, true);
  assert.equal(marker(), null);
  assert.equal(issuerCalls, 0);
  env.TRIGGER_ACCOUNT_ADMIN = {
    fetch: async (request) => {
      issuerCalls++;
      const body = await request.json();
      assert.equal(body.accountUserId, accountUserId);
      return Response.json({
        deleted: true,
        sessionsRevoked: true,
        accountUserId: "trigger:other",
      });
    },
  };
  assert.equal((await deletion.requestAccountDeletion(f.db, user, erase)).pending, true);
  assert.equal(marker(), null);
  env.TRIGGER_ACCOUNT_ADMIN = {
    fetch: async () => Response.json({ deleted: true, sessionsRevoked: true, accountUserId }),
  };
  const complete = await deletion.requestAccountDeletion(f.db, user, erase);
  assert.equal(complete.deleted, true);
  assert.equal(complete.purgeAfter, deadline);
  assert.ok(marker());
  assert.equal(f.raw.prepare("SELECT count(*) n FROM account_erasure_acknowledgements").get().n, 1);
  f.raw
    .prepare(
      "INSERT INTO account_deletions(account_user_id,email,requested_at,purge_after,clerk_deleted_at) VALUES(?,?,?,?,?)",
    )
    .run("clerk:user_old", "", "2020-01-01", "2020-02-01", "2020-01-02");
  const legacyBefore = f.raw
    .prepare("SELECT * FROM account_deletions WHERE account_user_id='clerk:user_old'")
    .get();
  await deletion.runAccountPurgeBatch(f.db, erase);
  const legacyAfter = f.raw
    .prepare("SELECT * FROM account_deletions WHERE account_user_id='clerk:user_old'")
    .get();
  assert.equal(legacyAfter.purge_after, legacyBefore.purge_after);
  assert.equal(legacyAfter.purged_at, null);
  assert.equal((await deletion.purgeAccountPrivateData(f.db, "clerk:user_old")).purged, false);
  assert.equal(
    f.raw
      .prepare(
        "SELECT count(*) n FROM account_erasure_acknowledgements WHERE account_user_id='clerk:user_old'",
      )
      .get().n,
    0,
  );
  assert.equal(
    f.raw
      .prepare("SELECT purge_after FROM account_deletions WHERE account_user_id=?")
      .get(accountUserId).purge_after,
    deadline,
  );
});
