import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const subject = "trigger:synthetic-opaque-123";

test("actual account billing handler serves only the verified Trigger subject without contact data", async (t) => {
  const f = await d1Fixture(t);
  for (const [id, account] of [
    ["own-checkout", subject],
    ["other-checkout", "trigger:other"],
  ]) {
    f.raw
      .prepare(
        "INSERT INTO academy_d1_checkouts(id,course_id,account_user_id,request_key,amount_minor,status) VALUES(?,'course',?,?,100,'open')",
      )
      .run(id, account, `fixture-request-${id}`);
  }
  let user = { accountUserId: subject, email: "", provider: "trigger" };
  const route = await loadD1Module("app/api/account/billing/route.ts", {
    getD1: () => ({ ...f.db, withSession: () => f.db }),
    getCustomerContext: () => ({ user }),
  });
  const response = await route.GET(new Request("https://tngo.tv/api/account/billing"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(
    body.orders.map((row) => row.orderId),
    ["own-checkout"],
  );
  assert.doesNotMatch(JSON.stringify(body), /email|phone|other-checkout/);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const query = await route.GET(
    new Request("https://tngo.tv/api/account/billing?accountUserId=trigger:other"),
  );
  assert.equal(query.status, 400);
  user = null;
  assert.equal((await route.GET(new Request("https://tngo.tv/api/account/billing"))).status, 401);
});

test("billing subject validation accepts opaque Trigger identities, rejects contact and malformed identities", async (t) => {
  const f = await d1Fixture(t);
  const billing = await loadD1Module("lib/server/customer-billing.ts");
  for (const account of [subject, "trigger:123456789"])
    assert.deepEqual((await billing.getCustomerBillingHistory(f.db, account)).orders, []);
  for (const account of [
    "",
    "trigger:",
    "trigger:member@example.invalid",
    "member@example.invalid",
    "trigger:bad subject",
    "clerk:user_Legacy",
    "clerk:user_",
    "trigger:" + "a".repeat(181),
  ])
    await assert.rejects(
      () => billing.getCustomerBillingHistory(f.db, account),
      (error) => error.code === "ACCOUNT_REQUIRED" && error.status === 401,
    );
});

test("absent Trigger email cannot select redacted or anonymous legacy contact rows", async (t) => {
  const f = await d1Fixture(t);
  const { ownedAccountScopes } = await loadD1Module("lib/server/account-data.ts");
  const tables = new Set([
    "newsletter_preferences",
    "invitation_waitlist",
    "invitation_delivery_queue",
    "devices",
    "playback_progress",
    "playback_progress_events",
    "playback_sessions",
    "organization_memberships",
    "course_leads",
    "account_preferences",
  ]);
  const scopes = ownedAccountScopes(tables, { accountUserId: subject, email: "" });
  assert.deepEqual(scopes.map((scope) => scope.table).sort(), [
    "account_preferences",
    "course_leads",
    "devices",
    "newsletter_preferences",
    "organization_memberships",
    "playback_progress",
    "playback_progress_events",
    "playback_sessions",
  ]);
  for (const scope of scopes) assert.deepEqual(scope.values, [subject]);
  assert.throws(
    () => ownedAccountScopes(tables, { accountUserId: "", email: "" }),
    /subject required/,
  );
  // Real migration schema: several unrelated anonymous rows have no contact address.
  f.raw
    .prepare(
      "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind) VALUES(?,'org_tngo',?,?,'enquiry')",
    )
    .run("anonymous-other", "trigger:other", "");
  f.raw
    .prepare(
      "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind) VALUES(?,'org_tngo',?,?,'enquiry')",
    )
    .run("own-private", subject, "");
  const service = await loadD1Module("lib/server/account-export.ts", f.deps);
  const exported = await service.exportAccountData(f.db, { accountUserId: subject, email: "" });
  assert.deepEqual(
    exported.course_leads.map((row) => row.id),
    ["own-private"],
  );
  assert.equal(Object.hasOwn(exported, "invitation_waitlist"), false);
  assert.deepEqual(exported.newsletter_preferences, []);
});

test("remaining-data check never treats empty email as a match in every JSON payload", async (t) => {
  const f = await d1Fixture(t);
  const { remainingAccountData } = await loadD1Module("lib/server/account-data.ts");
  f.raw
    .prepare(
      "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'fixture','account',?,?,?)",
    )
    .run(
      "unrelated-evidence",
      "",
      "trigger:other",
      "synthetic-request",
      JSON.stringify({ unrelated: true }),
    );
  const user = { accountUserId: subject, email: "" };
  assert.deepEqual(await remainingAccountData(f.db, new Set(["audit_events"]), user), []);
  f.raw
    .prepare(
      "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json) VALUES(?,'org_tngo',?,'fixture','account',?,?,?)",
    )
    .run(
      "actual-evidence",
      "",
      subject,
      "synthetic-request-2",
      JSON.stringify({ accountUserId: subject }),
    );
  assert.deepEqual(await remainingAccountData(f.db, new Set(["audit_events"]), user), [
    "audit_events",
  ]);
  await assert.rejects(
    () => remainingAccountData(f.db, new Set(["audit_events"]), { accountUserId: "", email: "" }),
    /subject required/,
  );
});

test("newsletter audit omits contacts and its receipt binds the subject with replay/version protections", async (t) => {
  const f = await d1Fixture(t);
  const newsletter = await loadD1Module("lib/server/newsletter-preferences.ts", f.deps);
  const principal = {
    provider: "trigger",
    accountUserId: "trigger:user_PrivacyAudit",
    email: "synthetic-audit@privacy.invalid",
  };
  const previous = await newsletter.getNewsletterPreference(principal, f.db);
  const body = {
    preferenceScope: previous.preferenceScope,
    expectedVersion: previous.version,
    subscribed: true,
    consentConfirmed: true,
  };
  const saved = await newsletter.saveNewsletterPreference(
    body,
    "opaque-audit-request-01",
    principal,
    f.db,
  );
  assert.equal(saved.status, "subscribed");
  const rows = f.raw
    .prepare(
      "SELECT actor_email,payload_json FROM audit_events WHERE action='newsletter.preference.recorded'",
    )
    .all();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actor_email, "");
  assert.equal(
    f.raw.prepare("SELECT account_user_id FROM newsletter_preference_receipts").get()
      .account_user_id,
    principal.accountUserId,
  );
  assert.ok(!JSON.stringify(rows).includes(principal.email));
  const replayed = await newsletter.saveNewsletterPreference(
    body,
    "opaque-audit-request-01",
    principal,
    f.db,
  );
  assert.equal(replayed.replayed, true);
  assert.equal(
    f.raw
      .prepare("SELECT COUNT(*) n FROM audit_events WHERE action='newsletter.preference.recorded'")
      .get().n,
    1,
  );
  await assert.rejects(
    () =>
      newsletter.saveNewsletterPreference(
        { ...body, subscribed: false },
        "opaque-audit-request-02",
        principal,
        f.db,
      ),
    (error) => error.code === "PREFERENCE_VERSION_CHANGED",
  );
});

test("actual Academy enquiry handler retains the account subject without copying the sign-in contact", async (t) => {
  const f = await d1Fixture(t);
  const context = {
    user: {
      provider: "trigger",
      accountUserId: "trigger:user_LeadPrivacy",
      email: "synthetic-lead@privacy.invalid",
    },
  };
  const deps = {
    ...f.deps,
    getCustomerContext: () => context,
    academyLeadEmail: () => ({ send: async () => true }),
  };
  const route = await loadD1Module("app/api/academy/enquiries/route.ts", deps);
  const response = await route.POST(
    new Request("https://tngo.tv/api/academy/enquiries", {
      method: "POST",
      headers: { origin: "https://tngo.tv", "content-type": "application/json" },
      body: JSON.stringify({ courseId: "course", message: "Synthetic scheduling enquiry" }),
    }),
  );
  assert.equal(response.status, 201, await response.clone().text());
  const { id } = await response.json();
  const row = f.raw.prepare("SELECT * FROM course_leads WHERE id=?").get(id);
  assert.equal(row.account_user_id, context.user.accountUserId);
  assert.equal(row.email, "");
  assert.equal(row.message, "Synthetic scheduling enquiry");
  assert.ok(!JSON.stringify(row).includes(context.user.email));
  const service = await loadD1Module("lib/server/academy-d1-leads.ts", deps);
  for (const accountUserId of [undefined, null, "", "   ", "synthetic-lead@privacy.invalid"])
    await assert.rejects(
      () => service.createD1Lead({ accountUserId, email: context.user.email, kind: "enquiry" }),
      (error) => error.status === 401,
    );
  assert.equal(f.raw.prepare("SELECT COUNT(*) n FROM course_leads").get().n, 1);
});
