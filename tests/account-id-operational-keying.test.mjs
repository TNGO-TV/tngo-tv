import assert from "node:assert/strict";
import test from "node:test";
import { AsyncLocalStorage } from "node:async_hooks";
import { load, studiosFixture, insert } from "./helpers/studios-fixture.mjs";

async function fixture(t) {
  const f = await studiosFixture();
  t.after(f.close);
  const context = await load("lib/server/customer-context.ts", { AsyncLocalStorage });
  const dependencies = { ...context, getD1: () => f.db };
  Object.assign(dependencies, await load("lib/server/crypto.ts"));
  Object.assign(dependencies, await load("lib/server/request.ts", dependencies));
  Object.assign(dependencies, await load("lib/server/brand-studio.ts", dependencies));
  const user = (id = "trigger:owner", email = "") => ({
    accountUserId: id,
    email,
    displayName: "Account",
    fullName: null,
    provider: "trigger",
  });
  const as = (identity, action, owner = false) =>
    context.withCustomerContext(
      { user: identity, canUseOwnerMembership: owner, clerkSessionPresent: false },
      action,
    );
  return { ...f, dependencies, user, as, load: (path) => load(path, dependencies) };
}
const request = (path, method = "GET", body) =>
  new Request("https://tngo.tv" + path, {
    method,
    headers: { origin: "https://tngo.tv", "content-type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

test("owner entry point requires an explicit membership binding before and after contact removal", async (t) => {
  const f = await fixture(t),
    service = await f.load("lib/server/studio.ts");
  f.raw.exec("UPDATE organization_memberships SET account_user_id=NULL");
  const req = request("/api/studio/overview");
  const call = (user, configured = true) =>
    f.as(user, () => service.requireStudioOwner(req), configured);
  assert.equal((await call(f.user("trigger:owner", f.auth.actor))).response.status, 403);
  f.raw
    .prepare("UPDATE organization_memberships SET account_user_id=? WHERE id=?")
    .run("trigger:owner", "studio-fixture-owner");
  assert.equal((await call(f.user())).response, null);
  f.raw.exec("UPDATE organization_memberships SET user_email=''");
  assert.equal((await call(f.user())).response, null);
  assert.equal((await call(f.user("trigger:other", f.auth.actor))).response.status, 403);
  assert.equal((await call(f.user(), false)).response.status, 403);
  f.raw.exec("UPDATE organization_memberships SET status='revoked'");
  assert.equal((await call(f.user())).response.status, 403);
});

test("newsletter consent is account-bound, private and replay-safe across email changes and redaction", async (t) => {
  const f = await fixture(t);
  Object.assign(f.dependencies, await load("lib/domain/newsletter-preferences.ts"));
  const service = await f.load("lib/server/newsletter-preferences.ts");
  const user = f.user("trigger:learner", "old@example.test");
  const initial = await service.getNewsletterPreference(user, f.db);
  assert.equal(initial.accountUserId, user.accountUserId);
  assert.equal("email" in initial, false);
  const body = {
    subscribed: true,
    consentConfirmed: true,
    preferenceScope: initial.preferenceScope,
    expectedVersion: 0,
  };
  const key = "newsletter-key-000001";
  const first = await service.saveNewsletterPreference(body, key, user, f.db);
  const row = f.raw
    .prepare("SELECT * FROM newsletter_preferences WHERE account_user_id=?")
    .get(user.accountUserId);
  assert.equal(row.email, "");
  assert.equal(row.status, "subscribed");
  const changed = { ...user, email: "new@example.test" };
  assert.equal((await service.getNewsletterPreference(changed, f.db)).version, 1);
  assert.equal((await service.saveNewsletterPreference(body, key, changed, f.db)).replayed, true);
  const read = await service.getNewsletterPreference({ ...user, email: "" }, f.db);
  await service.saveNewsletterPreference(
    { ...body, subscribed: false, expectedVersion: read.version },
    "newsletter-key-000002",
    { ...user, email: "" },
    f.db,
  );
  assert.equal(
    (await service.saveNewsletterPreference(body, key, user, f.db)).version,
    first.version,
  );
  assert.equal((await service.getNewsletterPreference(user, f.db)).subscribed, false);
  const other = f.user("trigger:other", user.email);
  assert.equal((await service.getNewsletterPreference(other, f.db)).version, 0);
  await assert.rejects(service.saveNewsletterPreference(body, key, other, f.db), {
    code: "PREFERENCE_SCOPE_CHANGED",
  });
  assert.equal(f.raw.prepare("SELECT count(*) n FROM newsletter_preferences").get().n, 1);
});

test("accepted invitations authorize only the bound subject after contact removal", async (t) => {
  const f = await fixture(t);
  Object.assign(f.dependencies, await load("lib/domain/invitations.ts"));
  const service = await f.load("lib/server/invitations.ts");
  f.raw
    .prepare(
      `INSERT INTO invitations(id,email,role,token_hash,status,expires_at,invited_by,accepted_user_id,accepted_at,claim_id,created_at,updated_at)
    VALUES('bound','old@example.test','viewer',?,'accepted','2099-01-01','owner','trigger:learner','2026-12-20','claim','2026-12-20','2026-12-20')`,
    )
    .run("a".repeat(64));
  const check = (id, email = "") =>
    f.as(f.user(id, email), () => service.invitationAccessStatus(f.db));
  assert.equal((await check("trigger:learner")).accepted, true);
  assert.equal((await check("trigger:other", "old@example.test")).accepted, false);
  f.raw.exec("UPDATE invitations SET email='' WHERE id='bound'");
  assert.equal((await check("trigger:learner")).accepted, true);
});

test("TV tokens use account bindings and reject unbound legacy and mixed-account requests", async (t) => {
  const f = await fixture(t),
    token = "device-token-".padEnd(48, "x"),
    hash = await f.dependencies.sha256Hex(token);
  insert(f.raw, "devices", {
    id: "device-new",
    user_email: "old@example.test",
    account_user_id: "trigger:learner",
    device_identifier: "tv",
    platform: "web_tv",
    device_name: "TV",
    token_hash: hash,
    status: "active",
    token_expires_at: "2099-01-01",
  });
  const req = new Request("https://tngo.tv/api/v1/catalog/home", {
    headers: { authorization: `Bearer ${token}` },
  });
  const resolve = () => f.dependencies.resolveViewer(req);
  assert.equal((await resolve()).accountUserId, "trigger:learner");
  f.raw.exec("UPDATE devices SET user_email=''");
  assert.equal((await resolve()).accountUserId, "trigger:learner");
  assert.equal(await f.as(f.user("trigger:other"), resolve), null);
  f.raw.exec("UPDATE devices SET account_user_id=NULL");
  assert.equal(await resolve(), null);
});

test("Academy learner admission needs the verified subject, never contact data or headers", async (t) => {
  const f = await fixture(t),
    service = await f.load("lib/server/academy-learner.ts");
  const req = request("/api/academy/library");
  const auth = await f.as(f.user("trigger:learner"), () => service.requireAcademyLearner(req));
  assert.equal(auth.response, null);
  assert.equal(auth.principal.accountUserId, "trigger:learner");
  assert.equal(auth.principal.actor, "");
  assert.equal((await f.as(null, () => service.requireAcademyLearner(req))).response.status, 401);
  assert.equal(
    (await f.as(f.user("victim@example.test"), () => service.requireAcademyLearner(req))).response
      .status,
    401,
  );
});

test("reviewed binding transactions preserve records, reject conflicts and replay idempotently", async (t) => {
  const { bindingPlan } = await import("../scripts/account-id-binding-plan.mjs");
  const f = await fixture(t);
  f.raw.exec(
    "UPDATE organization_memberships SET account_user_id=NULL WHERE id='studio-fixture-owner'",
  );
  const row = {
    table: "organization_memberships",
    recordId: "studio-fixture-owner",
    accountUserId: "trigger:owner",
    evidenceReference: "review:verified-owner-001",
  };
  const sql = bindingPlan([row]);
  f.raw.exec(sql);
  f.raw.exec(sql);
  assert.equal(f.raw.prepare("SELECT count(*) n FROM account_identity_bindings").get().n, 1);
  assert.equal(
    f.raw.prepare("SELECT user_email FROM organization_memberships WHERE id=?").get(row.recordId)
      .user_email,
    f.auth.actor,
  );
  assert.throws(
    () => f.raw.exec(bindingPlan([{ ...row, accountUserId: "trigger:other" }])),
    /malformed JSON/,
  );
  f.raw.exec("ROLLBACK");
  assert.equal(
    f.raw
      .prepare("SELECT account_user_id FROM organization_memberships WHERE id=?")
      .get(row.recordId).account_user_id,
    row.accountUserId,
  );
  assert.throws(() => bindingPlan([{ ...row, accountUserId: "owner@example.test" }]), /Invalid/);
});

test("migration preserves legacy contacts and carries forward only unambiguous receipt-bound consent", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFile, readdir } = await import("node:fs/promises");
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  for (const file of (await readdir("drizzle"))
    .filter((f) => /^\d.*\.sql$/.test(f) && Number(f.slice(0, 4)) < 246)
    .sort())
    raw.exec(await readFile(`drizzle/${file}`, "utf8"));
  raw.exec(
    "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
  for (const id of ["one", "ambiguous", "orphan", "multi-a", "multi-b"]) {
    insert(raw, "newsletter_preferences", {
      id,
      organization_id: "org_tngo",
      email: `${id}@example.test`,
      external_id: `external-${id}`,
      status: "unsubscribed",
      version: 3,
      source: "account",
      consent_text_version: "v1",
      request_sha256: "a".repeat(64),
    });
  }
  let index = 0;
  for (const [id, sub] of [
    ["one", "trigger:one"],
    ["ambiguous", "trigger:a"],
    ["ambiguous", "trigger:b"],
    ["multi-a", "trigger:multi"],
    ["multi-b", "trigger:multi"],
  ]) {
    insert(raw, "newsletter_preference_receipts", {
      id: `receipt-${++index}`,
      organization_id: "org_tngo",
      account_user_id: sub,
      request_key_sha256: String(index).repeat(64),
      request_sha256: "a".repeat(64),
      preference_id: id,
      result_json: "{}",
    });
  }
  const before = raw
    .prepare("SELECT id,email,status,version FROM newsletter_preferences ORDER BY id")
    .all();
  raw.exec(await readFile("drizzle/0246_account_id_operational_keying.sql", "utf8"));
  assert.deepEqual(
    raw.prepare("SELECT id,email,status,version FROM newsletter_preferences ORDER BY id").all(),
    before,
  );
  assert.equal(
    raw.prepare("SELECT account_user_id FROM newsletter_preferences WHERE id='one'").get()
      .account_user_id,
    "trigger:one",
  );
  assert.equal(
    raw
      .prepare(
        "SELECT count(*) n FROM newsletter_preferences WHERE id<>'one' AND account_user_id IS NOT NULL",
      )
      .get().n,
    0,
  );
});

test("database owner guards use verified actor IDs after contacts are removed, never blank-email equality", async (t) => {
  const f = await fixture(t);
  f.raw.exec("UPDATE organization_memberships SET account_user_id='trigger:owner',user_email=''");
  const channel = f.raw
    .prepare(
      "SELECT c.id FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id WHERE c.channel_type='manufacturer' AND w.status='active' LIMIT 1",
    )
    .get();
  const write = f.raw.prepare(
    "INSERT INTO brand_capabilities(channel_id,organization_id,plan,version,updated_by,reason,actor_account_user_id,created_at,updated_at) VALUES(?,'org_tngo','standard',1,'trigger:owner','reviewed identity',?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
  );
  assert.throws(() => write.run(channel.id, "trigger:other"), /active same-company owner/);
  assert.throws(() => write.run(channel.id, null), /active same-company owner/);
  write.run(channel.id, "trigger:owner");
  f.raw.exec("UPDATE organization_memberships SET status='revoked'");
  assert.throws(
    () =>
      f.raw
        .prepare(
          "UPDATE brand_capabilities SET version=version+1,actor_account_user_id='trigger:owner' WHERE channel_id=?",
        )
        .run(channel.id),
    /active owner/,
  );
  assert.equal(
    f.raw.prepare("SELECT version FROM brand_capabilities WHERE channel_id=?").get(channel.id)
      .version,
    1,
  );
  const triggers = f.raw
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type='trigger' AND sql LIKE '%organization_memberships%'",
    )
    .all();
  for (const { sql } of triggers) assert.doesNotMatch(sql, /user_email/);
});
