import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFile, readdir } from "node:fs/promises";
import { load, insert } from "./helpers/studios-fixture.mjs";

async function fixture() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle", import.meta.url)))
    .filter((f) => /^\d.*\.sql$/.test(f))
    .sort()) {
    raw.exec(await readFile(new URL("../drizzle/" + file, import.meta.url), "utf8"));
    if (file.startsWith("0000_"))
      insert(raw, "organizations", {
        id: "org_tngo",
        slug: "tngo",
        name: "TNGO",
        kind: "platform",
      });
  }
  const context = {
    user: { accountUserId: "trigger:user_fixture", email: "policy@fixture.test", provider: "trigger" },
    canUseOwnerMembership: true,
  };
  let beforeWrite = null;
  class Statement {
    constructor(sql, args = []) {
      this.sql = sql;
      this.args = args;
    }
    bind(...args) {
      return new Statement(this.sql, args);
    }
    async first() {
      return raw.prepare(this.sql).get(...this.args) ?? null;
    }
    async run() {
      if (beforeWrite && this.sql.includes("INSERT INTO policy_receipt_batches")) {
        const hook = beforeWrite;
        beforeWrite = null;
        await hook();
      }
      return { meta: { changes: Number(raw.prepare(this.sql).run(...this.args).changes) } };
    }
  }
  const db = { prepare: (sql) => new Statement(sql) };
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const deps = { getD1: () => db, getCustomerContext: () => context, ...cryptoHelpers };
  Object.assign(deps, await load("lib/server/request.ts", deps));
  const service = await load("lib/server/policy-acceptance.ts", deps);
  const account = { purpose: "account" };
  const channel = raw.prepare("SELECT id,slug FROM channels WHERE slug='pof-usa'").get();
  insert(raw, "organization_memberships", {
    id: "policy-owner",
    account_user_id: "trigger:user_fixture",
    organization_id: "org_tngo",
    user_email: context.user.email,
    role: "owner",
    status: "active",
  });
  const creator = {
    purpose: "creator",
    channelSlug: channel.slug,
    representedParty: { kind: "organization", legalName: "Fixture entity" },
  };
  async function release(id = "release1", purpose = "account", published = true) {
    const keys = purpose === "account" ? ["terms", "privacy"] : ["creators", "terms", "community"];
    const documents = [];
    for (const documentKey of keys) {
      const markdown = `Fixture ${id} ${documentKey}`;
      documents.push({
        documentKey,
        version: id,
        title: documentKey,
        markdown,
        sha256: await cryptoHelpers.sha256Hex(markdown),
      });
    }
    raw
      .prepare("INSERT INTO policy_releases VALUES (?,?,?)")
      .run(id, JSON.stringify(documents), published ? "2026-01-01T00:00:00.000Z" : null);
    raw.prepare("INSERT INTO policy_templates VALUES (?,?,?)").run(
      id,
      purpose,
      JSON.stringify({
        wording: "Synthetic test wording only",
        items: keys.map((documentKey) => ({
          documentKey,
          action: documentKey === "privacy" ? "acknowledge" : "assent",
        })),
      }),
    );
  }
  function activate(id = "release1", purpose = "account") {
    if (raw.prepare("SELECT 1 FROM policy_requirements WHERE purpose=?").get(purpose))
      raw
        .prepare(
          "UPDATE policy_requirements SET generation=generation+1,release_id=?,template_version=? WHERE purpose=?",
        )
        .run(id, id, purpose);
    else raw.prepare("INSERT INTO policy_requirements VALUES (?,1,?,?)").run(purpose, id, id);
  }
  async function present(target = account) {
    const response = await service.presentPolicyAcceptance(
      new Request("https://fixture.test/api/policy"),
      target,
    );
    assert.equal(response.status, 200, await response.clone().text());
    return (await response.json()).presentation;
  }
  function body(p, target = account, key = crypto.randomUUID()) {
    return {
      presentationId: p.presentationId,
      idempotencyKey: key,
      items: p.documents.map(({ documentKey, version, sha256, action }) => ({
        documentKey,
        version,
        sha256,
        action,
        confirmed: true,
      })),
      ...(target.purpose === "creator"
        ? {
            templateVersion: p.templateVersion,
            entityType: p.entityType,
            entityId: p.entityId,
            representedParty: target.representedParty,
            capacityConfirmed: true,
            authorityConfirmed: true,
          }
        : {}),
    };
  }
  function submit(b, target = account, origin = "https://fixture.test") {
    return service.submitPolicyAcceptance(
      new Request("https://fixture.test/api/policy", {
        method: "POST",
        headers: { origin },
        body: JSON.stringify(b),
      }),
      target,
    );
  }
  const count = (table) => raw.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  return {
    raw,
    context,
    service,
    account,
    creator,
    release,
    activate,
    present,
    body,
    submit,
    count,
    hook: (fn) => {
      beforeWrite = fn;
    },
    close: () => raw.close(),
  };
}
async function scenario(fn) {
  const f = await fixture();
  try {
    await fn(f);
  } finally {
    f.close();
  }
}
test("migration is inert; unpublished review cannot become a requirement", () =>
  scenario(async (f) => {
    assert.equal(f.count("policy_requirements"), 0);
    assert.equal(await f.present(), null);
    await f.release("review", "account", false);
    assert.throws(() => f.activate("review"), /Invalid policy requirement/);
    assert.deepEqual(await (await f.service.policyAcceptanceStatus(f.account)).json(), {
      required: false,
      current: true,
      generation: null,
    });
  }));
test("complete durable receipts, lost response replay and separate current status after release change", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const p = await f.present();
    const b = f.body(p);
    const first = await f.submit(b);
    assert.equal(first.status, 201);
    const saved = await first.json();
    assert.equal(f.count("policy_document_receipts"), 2);
    assert.equal(f.count("policy_receipt_batches"), 1);
    assert.equal((await (await f.service.policyAcceptanceStatus(f.account)).json()).current, true);
    await f.release("release2");
    f.activate("release2");
    const replay = await f.submit(b);
    assert.equal(replay.status, 200);
    assert.deepEqual(await replay.json(), saved);
    assert.equal((await (await f.service.policyAcceptanceStatus(f.account)).json()).current, false);
    const stale = await f.submit({ ...b, idempotencyKey: crypto.randomUUID() });
    assert.equal(stale.status, 409);
  }));
test("release switch at write boundary produces no partial writes", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    await f.release("release2");
    f.hook(() => f.activate("release2"));
    const response = await f.submit(b);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, "POLICY_PRESENTATION_CHANGED");
    assert.equal(f.count("policy_receipt_batches"), 0);
    assert.equal(f.count("policy_document_receipts"), 0);
  }));
test("competing identical requests return one original complete batch", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    const responses = await Promise.all([f.submit(b), f.submit(b)]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 201]);
    assert.deepEqual(await responses[0].json(), await responses[1].json());
    assert.equal(f.count("policy_document_receipts"), 2);
  }));
test("competing same key/different presentation cannot alter winner", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const p1 = await f.present();
    const p2 = await f.present();
    const key = crypto.randomUUID();
    const responses = await Promise.all([
      f.submit(f.body(p1, f.account, key)),
      f.submit(f.body(p2, f.account, key)),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    assert.equal(f.count("policy_receipt_batches"), 1);
    assert.equal(f.count("policy_document_receipts"), 2);
  }));
test("distinct keys competing on one presentation cannot create duplicate batches", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const p = await f.present();
    const responses = await Promise.all([f.submit(f.body(p)), f.submit(f.body(p))]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    assert.equal(f.count("policy_receipt_batches"), 1);
  }));
test("actor-bound access and authentication apply on retry, legacy headers cannot substitute", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    assert.equal((await f.submit(b)).status, 201);
    f.context.user = { ...f.context.user, accountUserId: "trigger:user_other" };
    assert.equal((await f.submit(b)).status, 403);
    f.context.user = null;
    assert.equal((await f.submit(b)).status, 401);
    assert.equal(f.count("policy_receipt_batches"), 1);
  }));
test("origin, extra fields, missing/duplicate/unconfirmed documents are rejected", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    assert.equal((await f.submit(b, f.account, "https://outsider.test")).status, 403);
    assert.equal((await f.submit({ ...b, accountUserId: "spoof" })).status, 400);
    assert.equal((await f.submit({ ...b, items: b.items.slice(1) })).status, 409);
    assert.equal((await f.submit({ ...b, items: [b.items[0], b.items[0]] })).status, 400);
    assert.equal(
      (await f.submit({ ...b, items: b.items.map((i) => ({ ...i, confirmed: false })) })).status,
      400,
    );
    assert.equal(f.count("policy_receipt_batches"), 0);
  }));
test("failed second document insert rolls back batch and first receipt", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    f.raw.exec(
      "CREATE TRIGGER injected_receipt_failure BEFORE INSERT ON policy_document_receipts WHEN NEW.document_key='terms' BEGIN SELECT RAISE(ABORT,'injected'); END;",
    );
    assert.equal((await f.submit(b)).status, 503);
    assert.equal(f.count("policy_receipt_batches"), 0);
    assert.equal(f.count("policy_document_receipts"), 0);
    f.raw.exec("DROP TRIGGER injected_receipt_failure");
    assert.equal((await f.submit(b)).status, 201);
  }));
test("creator exact scope/party/template, separate confirmations and revoked authority", () =>
  scenario(async (f) => {
    await f.release("creator1", "creator");
    f.activate("creator1", "creator");
    const p = await f.present(f.creator);
    const b = f.body(p, f.creator);
    assert.equal((await f.submit({ ...b, authorityConfirmed: false }, f.creator)).status, 403);
    assert.equal((await f.submit({ ...b, entityId: "wrong" }, f.creator)).status, 403);
    assert.equal((await f.submit({ ...b, templateVersion: "wrong" }, f.creator)).status, 409);
    const other = {
      ...f.creator,
      representedParty: { kind: "individual", legalName: "Other party" },
    };
    assert.equal(
      (await f.submit({ ...b, representedParty: other.representedParty }, other)).status,
      409,
    );
    assert.equal((await f.submit(b, { ...f.creator, channelSlug: "unknown" })).status, 403);
    assert.equal((await f.submit(b, f.creator)).status, 201);
    assert.equal(f.count("policy_document_receipts"), 3);
    assert.equal((await (await f.service.policyAcceptanceStatus(other)).json()).current, false);
    f.raw
      .prepare("UPDATE organization_memberships SET status='suspended' WHERE id='policy-owner'")
      .run();
    assert.equal((await f.submit(b, f.creator)).status, 403);
  }));
test("scope revocation concurrent with first write denies batch", () =>
  scenario(async (f) => {
    await f.release("creator1", "creator");
    f.activate("creator1", "creator");
    const b = f.body(await f.present(f.creator), f.creator);
    f.hook(() =>
      f.raw.exec("UPDATE organization_memberships SET status='suspended' WHERE id='policy-owner'"),
    );
    assert.equal((await f.submit(b, f.creator)).status, 403);
    assert.equal(f.count("policy_receipt_batches"), 0);
  }));
test("history immutable and requirement generations cannot be reused", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    assert.equal((await f.submit(b)).status, 201);
    for (const table of [
      "policy_releases",
      "policy_templates",
      "policy_presentations",
      "policy_receipt_batches",
      "policy_document_receipts",
    ])
      assert.throws(() => f.raw.exec(`DELETE FROM ${table}`), /immutable/);
    assert.throws(() => f.raw.exec("UPDATE policy_templates SET content='{}'"), /immutable/);
    assert.throws(
      () => f.raw.exec("UPDATE policy_requirements SET generation=generation"),
      /generation/,
    );
    assert.throws(() => f.raw.exec("DELETE FROM policy_requirements"), /generation/);
    assert.throws(
      () =>
        f.raw.exec(
          "INSERT OR REPLACE INTO policy_requirements VALUES ('account',1,'release1','release1')",
        ),
      /generation/,
    );
    assert.throws(
      () =>
        f.raw.exec(
          "INSERT OR REPLACE INTO policy_receipt_batches SELECT 'replacement',presentation_id,actor,idempotency_key,request_digest,response,recorded_at FROM policy_receipt_batches",
        ),
      /cannot be replaced/,
    );
  }));
test("expired presentation and changed template rejected; presentation issuance bounded", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const p = await f.present();
    const b = f.body(p);
    // Insert an expired immutable presentation directly as historical test data.
    f.raw
      .prepare(
        `INSERT INTO policy_presentations SELECT 'expired',actor,purpose,scope,generation,release_id,template_version,snapshot,'2000-01-01T00:00:00.000Z' FROM policy_presentations WHERE id=?`,
      )
      .run(p.presentationId);
    assert.equal((await f.submit({ ...b, presentationId: "expired" })).status, 409);
    await f.release("template2");
    f.raw.exec(
      "UPDATE policy_requirements SET generation=generation+1,template_version='template2'",
    );
    assert.equal((await f.submit(b)).status, 409);
    for (let i = 0; i < 29; i++) await f.present();
    assert.equal(
      (await f.service.presentPolicyAcceptance(new Request("https://fixture.test"), f.account))
        .status,
      429,
    );
  }));
test("actor-scoped keys allow independent accounts; reordered items replay canonically", () =>
  scenario(async (f) => {
    await f.release();
    f.activate();
    const b = f.body(await f.present());
    const first = await (await f.submit(b)).json();
    assert.deepEqual(await (await f.submit({ ...b, items: [...b.items].reverse() })).json(), first);
    f.context.user = { ...f.context.user, accountUserId: "trigger:user_second" };
    const other = f.body(await f.present(), f.account, b.idempotencyKey);
    assert.equal((await f.submit(other)).status, 201);
    assert.equal(f.count("policy_receipt_batches"), 2);
  }));
test("immutable releases/templates cannot be replaced using SQLite REPLACE", () =>
  scenario(async (f) => {
    await f.release();
    assert.throws(
      () => f.raw.exec("INSERT OR REPLACE INTO policy_releases VALUES ('release1','[]',NULL)"),
      /cannot be replaced/,
    );
    assert.throws(
      () =>
        f.raw.exec("INSERT OR REPLACE INTO policy_templates VALUES ('release1','account','{}')"),
      /cannot be replaced/,
    );
  }));
test("scoped active brand_admin succeeds, suspended member and unbound owner are denied", () =>
  scenario(async (f) => {
    await f.release("creator1", "creator");
    f.activate("creator1", "creator");
    f.context.canUseOwnerMembership = false;
    assert.equal(
      (await f.service.presentPolicyAcceptance(new Request("https://fixture.test"), f.creator))
        .status,
      403,
    );
    const c = f.raw.prepare("SELECT id FROM channels WHERE slug='pof-usa'").get();
    // Fixture membership only; no application invitation flow or real identity claimed.
    insert(f.raw, "channel_invitations", {
      id: "fixture",
      organization_id: "org_tngo",
      channel_id: c.id,
      invited_email: f.context.user.email,
      role: "brand_admin",
      status: "accepted",
      token_sha256: "a".repeat(64),
      accepted_by: f.context.user.email,
      accepted_at: "2026-01-01T00:00:00.000Z",
    });
    insert(f.raw, "channel_memberships", {
      id: "policy-admin",
      organization_id: "org_tngo",
      channel_id: c.id,
      user_email: f.context.user.email,
      account_user_id: f.context.user.accountUserId,
      role: "brand_admin",
      status: "active",
      invitation_id: "fixture",
      activated_by: f.context.user.email,
      activated_at: "2026-01-01T00:00:00.000Z",
    });
    const b = f.body(await f.present(f.creator), f.creator);
    assert.equal((await f.submit(b, f.creator)).status, 201);
    f.raw.exec(
      "UPDATE channel_memberships SET status='suspended',suspended_by='fixture',suspended_at='2026-01-01T00:00:00.000Z',version=version+1 WHERE id='policy-admin'",
    );
    assert.equal((await f.submit(b, f.creator)).status, 403);
  }));

test("channel slug reassignment during submission cannot change the bound entity", () =>
  scenario(async (f) => {
    await f.release("creator1", "creator");
    f.activate("creator1", "creator");
    const b = f.body(await f.present(f.creator), f.creator);
    f.hook(() =>
      f.raw.exec(
        "UPDATE channels SET slug='policy-old-channel' WHERE slug='pof-usa'; UPDATE channels SET slug='pof-usa' WHERE slug='hardy-rifles'",
      ),
    );
    assert.equal((await f.submit(b, f.creator)).status, 409);
    assert.equal(f.count("policy_receipt_batches"), 0);
  }));

test("Trigger account policy receipts require only the verified opaque subject and remain replay/scoped", () =>
  scenario(async (f) => {
    f.context.user = {
      accountUserId: "trigger:privacy-policy-123",
      email: "",
      provider: "trigger",
    };
    await f.release();
    f.activate();
    const presentation = await f.present();
    assert.equal(presentation.accountUserId, f.context.user.accountUserId);
    const input = f.body(presentation);
    const response = await f.submit(input);
    assert.equal(response.status, 201);
    const first = await response.json();
    assert.deepEqual(await (await f.submit(input)).json(), first);
    assert.equal(f.count("policy_receipt_batches"), 1);
    const rows = f.raw.prepare("SELECT actor,response FROM policy_receipt_batches").all();
    assert.equal(rows[0].actor, "trigger:privacy-policy-123");
    assert.doesNotMatch(JSON.stringify(rows), /policy@fixture.test|phone|email/);
    f.context.user = { ...f.context.user, accountUserId: "trigger:another-account" };
    assert.equal((await f.submit(input)).status, 403);
    assert.equal(f.count("policy_receipt_batches"), 1);
  }));

test("Trigger policy rejects contact-shaped subjects and fails closed for unbound creator membership", () =>
  scenario(async (f) => {
    for (const accountUserId of [
      undefined,
      null,
      37,
      "trigger:",
      "trigger:member@example.invalid",
      "clerk:user_wrongprovider",
    ]) {
      f.context.user = { accountUserId, email: "", provider: "trigger" };
      const response = await f.service.presentPolicyAcceptance(
        new Request("https://fixture.test/api/policy"),
        f.account,
      );
      assert.equal(response.status, 401);
    }
    f.context.user = {
      accountUserId: "trigger:privacy-policy-123",
      email: "",
      provider: "trigger",
    };
    const response = await f.service.presentPolicyAcceptance(
      new Request("https://fixture.test/api/policy"),
      { ...f.creator, representedParty: { kind: "individual", legalName: "Synthetic Creator" } },
    );
    assert.equal(response.status, 403);
    assert.equal(f.count("policy_presentations"), 0);
  }));
