import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

test("W03/W22: two workers, ten failures and twelve later intents reconcile once", async (t) => {
  const f = await d1Fixture(t);
  const service = await loadD1Module("lib/server/account-deletion.ts", {
    ...f.deps,
    eraseSocialChats: async () => {},
    logError: () => {},
  });
  const insert = f.raw.prepare(`INSERT INTO account_deletions
    (account_user_id,email,requested_at,purge_after,last_stage)
    VALUES(?,'','2026-01-01','2026-01-31','intent_pending')`);
  for (let i = 0; i < 22; i++) insert.run("trigger:u" + String(i).padStart(2, "0"));
  f.raw
    .exec(`INSERT INTO social_profiles(id,account_user_id,name,bio,privacy,status,settings_json,interests_json,created_at,updated_at)
    VALUES('p','trigger:u00','Member','','private','active','{}','[]','2026-01-01','2026-01-01')`);
  const calls = new Set();
  let recovering = false;
  const run = (at) =>
    service.runAccountPurgeBatch(
      f.db,
      async (accountUserId) => {
        if (!recovering && accountUserId < "trigger:u10") throw new Error("offline");
        if (calls.has(accountUserId)) calls.add("duplicate");
        calls.add(accountUserId);
        return { accountUserId, vaultPurged: true, issuerDeleted: true, sessionsRevoked: true };
      },
      at,
    );
  const at = "2026-01-02T00:00:00.000Z";
  for (let i = 0; i < 3; i++) await Promise.all([run(at), run(at)]);
  assert.equal(calls.size, 12);
  assert.equal(
    f.raw
      .prepare("SELECT count(*) n FROM account_deletions WHERE last_stage='intent_pending'")
      .get().n,
    10,
  );
  const status = () =>
    f.raw.prepare("SELECT status FROM social_profiles WHERE id='p'").get().status;
  assert.equal(status(), "active");
  recovering = true;
  await run("2026-01-03T00:00:00.000Z");
  assert.equal(calls.size, 22);
  assert.equal(status(), "deleted");
  assert.equal(
    f.raw.prepare("SELECT count(*) n FROM account_deletions WHERE purge_after='2026-01-31'").get()
      .n,
    22,
  );
});

test("W04: accept only the documented idempotent vault response for the requested subject", async () => {
  const service = await loadD1Module("lib/server/executive-contact-vault.ts");
  const env = { TNGO_VAULT_URL: "https://vault.invalid", TNGO_VAULT_INGEST_TOKEN: "fixture" };
  const purge = (status) =>
    service.purgeExecutiveContact(env, "trigger:fixture", async (url) => {
      assert.ok(url.endsWith("/contacts/trigger%3Afixture"));
      return new Response(null, { status });
    });
  for (const code of [200, 404, 503]) await assert.rejects(purge(code), /VAULT_UNAVAILABLE/);
  assert.equal((await purge(204)).purged, true);
});
