import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { insert, load } from "./helpers/studios-fixture.mjs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { d1Fixture, loadD1Module } from "./support/academy-d1-fixture.mjs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const customerEmail = "synthetic-member@privacy.invalid";
const accountUserId = "trigger:synthetic-member";
const actor = "synthetic-owner@privacy.invalid";
const request = (path) => new Request(`https://tngo.tv${path}`);
const contactKey = /email|phone|mobile_number|contact_phone/i;
function assertNoContacts(value) {
  if (Array.isArray(value)) return value.forEach(assertNoContacts);
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      // Delivery state is not an address. No other contact fields belong in this API.
      assert.ok(key === "email_status" || !contactKey.test(key), `Contact response field: ${key}`);
      assertNoContacts(child);
    }
  } else if (typeof value === "string") {
    assert.ok(
      !value.includes(customerEmail) && !value.includes(actor),
      "Contact value in response",
    );
  }
}
const owner = async () => ({ organizationId: "org_tngo", actor, response: null });

test("Studio leads SSR withholds legacy contact text and preserves its owner checks", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare(
      "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind,message) VALUES(?,'org_tngo',?,?,'instructor',?)",
    )
    .run("legacy-lead", accountUserId, customerEmail, "Phone +12025550123 " + customerEmail);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES('privacy-owner','org_tngo','',?,'owner','active')",
    )
    .run("trigger:owner");
  let allowed = true;
  let currentId = "trigger:owner";
  const page = await load("app/studio/leads/page.tsx", {
    React,
    ...(await load("app/studio/leads/leads-content.tsx", { React })),
    getD1: () => f.db,
    requireCustomerUser: async () => ({ email: actor, accountUserId: currentId }),
    ownerIdentityAllowed: () => allowed,
    notFound: () => {
      throw new Error("NOT_FOUND");
    },
  });
  const html = renderToStaticMarkup(await page.default());
  assert.match(html, /legacy-lead/);
  assert.ok(html.includes(accountUserId));
  assert.ok(!html.includes(customerEmail));
  assert.ok(!html.includes("+12025550123"));
  allowed = false;
  await assert.rejects(() => page.default(), /NOT_FOUND/);
  allowed = true;
  currentId = "trigger:other-account";
  await assert.rejects(() => page.default(), /NOT_FOUND/);
});

test("Studio leads HTTP response does not expose contact columns or raw enquiry text", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare(
      "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind,message) VALUES(?,'org_tngo',?,?,'enquiry',?)",
    )
    .run("private-lead", accountUserId, customerEmail, `Call +12025550123 or ${customerEmail}`);
  const route = await loadD1Module("app/api/studio/leads/route.ts", {
    ...f.deps,
    requireStudioOwner: owner,
  });
  const response = await route.GET(request("/api/studio/leads"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const body = await response.json();
  assert.equal(body.leads[0].accountUserId, accountUserId);
  assert.equal(body.leads[0].id, "private-lead");
  assertNoContacts(body);
  assert.ok(!JSON.stringify(body).includes("+12025550123"));
});

test("Studio invitation HTTP list exposes operational IDs, not recipients", async (t) => {
  const f = await d1Fixture(t);
  const service = await loadD1Module("lib/server/invitations.ts", f.deps);
  const invite = await service.issueInvitationInvite(
    f.db,
    { email: customerEmail, role: "viewer" },
    actor,
  );
  f.raw
    .prepare("INSERT INTO invitation_waitlist(id,email,role,created_at) VALUES(?,?,?,?)")
    .run("private-waitlist", customerEmail, "viewer", new Date().toISOString());
  const route = await loadD1Module("app/api/studio/invitations/route.ts", {
    ...f.deps,
    requireStudioOwner: owner,
    env: {},
    emailConfigured: () => false,
  });
  const response = await route.GET(request("/api/studio/invitations"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.invites[0].id, invite.id);
  assert.equal(body.waitlist[0].id, "private-waitlist");
  assertNoContacts(body);
});

test("Studio overview HTTP audit serialization withholds actor contacts", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare(
      "INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id) VALUES(?,'org_tngo',?,'fixture','account',?,?)",
    )
    .run("private-audit", actor, accountUserId, "synthetic-request");
  const route = await loadD1Module("app/api/studio/overview/route.ts", {
    ...f.deps,
    requireStudioOwner: owner,
    getVerifiedFoundingBrandChannels: async () => [],
    listPlayableBrandTitleIds: async () => ({ films: [], stories: [] }),
  });
  const response = await route.GET(request("/api/studio/overview"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.audit[0].action, "fixture");
  assertNoContacts(body);
});

test("Studio owners HTTP response must obey the same vault boundary", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,account_user_id,role,status) VALUES(?,'org_tngo',?,?,'owner','active')",
    )
    .run("synthetic-owner-membership", actor, "trigger:synthetic-owner");
  const route = await loadD1Module("app/api/studio/owners/route.ts", {
    ...f.deps,
    requireStudioOwner: owner,
    env: {},
    configuredOwnerSubjects: () => [],
    actorUserId: () => "trigger:synthetic-owner",
    customerConfiguration: () => ({ enabled: true }),
    createClerkClient: () => ({ users: { getUserList: async () => ({ data: [] }) } }),
  });
  const response = await route.GET(request("/api/studio/owners"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.owners.length, 1, "An empty fixture must not pass the privacy gate");
  assertNoContacts(body);
});

test("0247 operational contact migration is present and journaled", () => {
  const journal = JSON.parse(read("drizzle/meta/_journal.json"));
  assert.ok(
    journal.entries.some((entry) => entry.tag === "0247_zero_pii_operational_guard"),
    "0247 must follow the account-ID prerequisite",
  );
  assert.ok(read("drizzle/0247_zero_pii_operational_guard.sql").trim());
  const index = journal.entries.findIndex(
    (entry) => entry.tag === "0247_zero_pii_operational_guard",
  );
  assert.match(journal.entries[index - 1].tag, /^0246_/);
  assert.ok(
    !readdirSync(new URL("../drizzle/", import.meta.url)).some((file) => file.startsWith("0245_")),
  );
});

test("new migrations cannot add customer contact columns to operational D1", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec("PRAGMA foreign_keys=ON");
  function columns() {
    return new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .flatMap(({ name }) =>
          db
            .prepare(`PRAGMA table_info(${JSON.stringify(name)})`)
            .all()
            .map((column) => `${name}.${column.name}`),
        ),
    );
  }
  for (const file of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort()) {
    const before = columns();
    db.exec(read(`drizzle/${file}`));
    if (Number(file.slice(0, 4)) < 247) continue;
    for (const column of columns()) {
      if (before.has(column)) continue;
      assert.ok(
        !/(?:^|\.)(?:.*_)?(?:email|phone|phone_number|mobile_number|contact_phone)$/.test(column),
        `${file} introduces a contact column: ${column}`,
      );
    }
  }
});

test("executive vault stays write-only in Worker and has no GET/D1 route", () => {
  const source = ts.createSourceFile(
    "vault.ts",
    read("lib/server/executive-contact-vault.ts"),
    ts.ScriptTarget.Latest,
  );
  for (const statement of source.statements) {
    if (!statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)) continue;
    const names = ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.map((d) => d.name.getText(source))
      : statement.name
        ? [statement.name.text]
        : [];
    for (const name of names) assert.doesNotMatch(name, /^(?:read|get|list|search|export)/i);
    assert.ok(!ts.isExportDeclaration(statement), "Unreviewed vault re-exports are forbidden");
  }
  const route = read("app/api/account/vault-contact/route.ts");
  assert.doesNotMatch(
    route,
    /export\s+(?:async\s+)?function\s+GET\b|export\s+(?:const|let)\s+GET\b/,
  );
  assert.doesNotMatch(
    route.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ""),
    /\b(?:getD1|D1Database|loadD1Module)\b|from\s+["'][^"']*\bdb["']/,
  );
});

test("Brand access HTTP list returns opaque membership identity and no actor/recipient contacts", async (t) => {
  const f = await d1Fixture(t);
  insert(f.raw, "channels", {
    id: "synthetic-brand",
    organization_id: "org_tngo",
    slug: "synthetic-brand",
    name: "Synthetic Brand",
    channel_type: "manufacturer",
    verification_status: "verified",
    publishing_status: "active",
  });
  insert(f.raw, "channel_studio_workspaces", {
    channel_id: "synthetic-brand",
    organization_id: "org_tngo",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "channel_media_terms_v1",
    created_by: actor,
    updated_by: actor,
  });
  const channel = f.raw
    .prepare(
      "SELECT c.id FROM channels c JOIN channel_studio_workspaces w ON w.channel_id=c.id WHERE w.status='active' AND c.channel_type='manufacturer' LIMIT 1",
    )
    .get();
  assert.ok(channel, "A real migrated brand workspace must exist");
  const service = await loadD1Module("lib/server/invitations.ts", f.deps);
  const invite = await service.issueInvitationInvite(
    f.db,
    {
      email: customerEmail,
      role: "brand",
      brand: channel.id,
      accountUserId,
      evidenceReference: "fixture:owner-reviewed",
    },
    actor,
  );
  await service.acceptInvitationInvite(f.db, await f.sha256Hex(invite.token), {
    email: customerEmail,
    accountUserId,
  });
  const route = await loadD1Module("app/api/studio/brand-access/route.ts", {
    ...f.deps,
    requireStudioOwner: owner,
  });
  const response = await route.GET(request("/api/studio/brand-access"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.invitations.length > 0);
  assert.equal(
    body.memberships.find((member) => member.accountUserId === accountUserId)?.status,
    "active",
  );
  assertNoContacts(body);
  const created = await route.POST(
    new Request("https://tngo.tv/api/studio/brand-access", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://tngo.tv" },
      body: JSON.stringify({
        channelId: channel.id,
        accountUserId: "trigger:second-member",
        evidenceReference: "fixture:second-reviewed",
        role: "brand_viewer",
      }),
    }),
  );
  assert.equal(created.status, 201, await created.clone().text());
  const createdBody = await created.json();
  assert.equal(createdBody.invitation.status, "pending");
  assertNoContacts(createdBody);
  assert.ok(!JSON.stringify(createdBody).includes("second-member@privacy.invalid"));
  const patch = (path, payload) =>
    new Request(`https://tngo.tv${path}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: "https://tngo.tv" },
      body: JSON.stringify(payload),
    });
  const revoke = await loadD1Module(
    "app/api/studio/brand-access/invitations/[invitationId]/route.ts",
    { ...f.deps, requireStudioOwner: owner },
  );
  const revoked = await revoke.PATCH(
    patch("/api/studio/brand-access/invitations/fixture", { action: "revoke", expectedVersion: 1 }),
    { params: Promise.resolve({ invitationId: createdBody.invitation.id }) },
  );
  assert.equal(revoked.status, 200, await revoked.clone().text());
  assertNoContacts(await revoked.json());
  const membership = body.memberships.find((row) => row.accountUserId === accountUserId);
  const manage = await loadD1Module(
    "app/api/studio/brand-access/memberships/[membershipId]/route.ts",
    { ...f.deps, requireStudioOwner: owner },
  );
  const suspended = await manage.PATCH(
    patch("/api/studio/brand-access/memberships/fixture", {
      action: "suspend",
      expectedVersion: membership.version,
    }),
    { params: Promise.resolve({ membershipId: membership.id }) },
  );
  assert.equal(suspended.status, 200, await suspended.clone().text());
  assertNoContacts(await suspended.json());
  const audit = f.raw
    .prepare(
      "SELECT payload_json FROM channel_audit_events WHERE action IN ('brand_access.invitation_revoked','brand_access.membership_suspended')",
    )
    .all();
  assert.equal(audit.length, 2);
  for (const row of audit) {
    assertNoContacts(JSON.parse(row.payload_json));
    assert.ok(!row.payload_json.includes("second-member@privacy.invalid"));
  }
});

test("account JSON and streamed JSON exports use opaque account identity and exclude contact columns", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare(
      "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind) VALUES(?,'org_tngo',?,?,'enquiry')",
    )
    .run("export-lead", accountUserId, customerEmail);
  f.raw
    .prepare(
      "INSERT INTO course_leads(id,organization_id,account_user_id,email,kind) VALUES(?,'org_tngo',?,?,'enquiry')",
    )
    .run("other-account-lead", "trigger:other-member", customerEmail);
  const service = await loadD1Module("lib/server/account-export.ts", f.deps);
  const user = { accountUserId, email: customerEmail, displayName: "Synthetic member" };
  const normal = await service.exportAccountData(f.db, user);
  let text = "";
  for await (const chunk of service.streamAccountJson(f.db, user)) text += chunk;
  const streamed = JSON.parse(text);
  for (const body of [normal, streamed]) {
    assert.equal(body.account.id, accountUserId);
    assert.equal(
      body.course_leads.length,
      1,
      "Shared/reassigned email must never join two accounts",
    );
    assert.equal(body.course_leads[0].id, "export-lead");
    assertNoContacts(body);
  }
});

function directContactStorageCalls(text, file) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const violations = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      /(?:setItem(?:Async)?|multiSet|executeSql|runAsync|writeAsStringAsync)$/.test(
        node.expression.getText(source),
      )
    ) {
      for (const arg of node.arguments) {
        const value = arg.getText(source);
        if (/\b(?:email(?:Address)?|phone(?:Number)?|mobile_number|contact_phone)\b/i.test(value))
          violations.push(value);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return violations;
}
test("mobile contact persistence guard rejects direct email/phone storage", () => {
  function files(path) {
    return readdirSync(new URL(`../${path}`, import.meta.url), { withFileTypes: true }).flatMap(
      (entry) =>
        entry.isDirectory()
          ? files(`${path}/${entry.name}`)
          : /\.tsx?$/.test(entry.name)
            ? [`${path}/${entry.name}`]
            : [],
    );
  }
  for (const file of files("mobile/src"))
    assert.deepEqual(directContactStorageCalls(read(file), file), [], file);
  assert.equal(
    directContactStorageCalls(
      'SecureStore.setItemAsync("profile", JSON.stringify({ email: user.email, phoneNumber: user.phoneNumber }))',
      "mutation.ts",
    ).length,
    1,
  );
  assert.equal(
    directContactStorageCalls('AsyncStorage.setItem("email", email)', "mutation.ts").length,
    2,
  );
});

async function preScrubFixture(t) {
  const base = await d1Fixture(t);
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((f) => /^\d{4}_.+\.sql$/.test(f) && Number(f.slice(0, 4)) < 247)
    .sort())
    raw.exec(read(`drizzle/${file}`));
  raw.exec(
    "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
  const db = {
    withSession: () => db,
    prepare(sql) {
      let values = [];
      const statement = {
        bind(...args) {
          values = args;
          return statement;
        },
        async first() {
          return raw.prepare(sql).get(...values) ?? null;
        },
        async all() {
          return { results: raw.prepare(sql).all(...values), success: true };
        },
        async run() {
          return { meta: raw.prepare(sql).run(...values), success: true };
        },
      };
      return statement;
    },
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const deps = { ...base.deps, getD1: () => db };
  return { raw, db, deps, sha256Hex: base.sha256Hex };
}
function applyScrub(raw) {
  raw.exec("BEGIN");
  try {
    raw.exec(read("drizzle/0247_zero_pii_operational_guard.sql"));
    raw.exec("COMMIT");
  } catch (error) {
    raw.exec("ROLLBACK");
    throw error;
  }
}

test("0247 replays after 0246, preserves subjects/consent/authorization and does not adopt unbound accounts", async (t) => {
  const f = await preScrubFixture(t);
  const subject = "trigger:scrub-owner";
  insert(f.raw, "organization_memberships", {
    id: "bound-owner",
    organization_id: "org_tngo",
    account_user_id: subject,
    user_email: customerEmail,
    role: "owner",
    status: "active",
  });
  insert(f.raw, "organization_memberships", {
    id: "unbound-owner",
    organization_id: "org_tngo",
    account_user_id: null,
    user_email: "unbound@privacy.invalid",
    role: "owner",
    status: "active",
  });
  const principal = { provider: "trigger", accountUserId: subject, email: customerEmail };
  let context = { user: principal, canUseOwnerMembership: true };
  const identity = await loadD1Module("lib/server/customer-context.ts");
  const deps = { ...f.deps, ...identity };
  const studio = await loadD1Module("lib/server/studio.ts", deps);
  const authorize = () =>
    identity.withCustomerContext(context, () =>
      studio.requireStudioOwner(request("/api/studio/overview")),
    );
  const newsletter = await loadD1Module("lib/server/newsletter-preferences.ts", deps);
  const current = await newsletter.getNewsletterPreference(principal, f.db);
  const input = {
    subscribed: true,
    consentConfirmed: true,
    preferenceScope: current.preferenceScope,
    expectedVersion: 0,
  };
  await newsletter.saveNewsletterPreference(input, "scrub-consent-request-001", principal, f.db);
  f.raw
    .prepare("UPDATE newsletter_preferences SET email=? WHERE account_user_id=?")
    .run(customerEmail, subject);
  const consentBefore = await newsletter.getNewsletterPreference(principal, f.db);
  insert(f.raw, "course_leads", {
    id: "scrub-intake",
    organization_id: "org_tngo",
    account_user_id: subject,
    email: customerEmail,
    kind: "instructor",
    message: "Synthetic application",
  });
  const applicationEvidence = {
    name: "Synthetic Instructor",
    credentials: "Synthetic qualification",
  };
  insert(f.raw, "academy_instructor_applications_d1", {
    lead_id: "scrub-intake",
    claim_token_hash: "a".repeat(64),
    payload_json: JSON.stringify({
      ...applicationEvidence,
      email: customerEmail,
      phone: "+12025550123",
      alternateEmail: "alternative@privacy.invalid",
      privateContact: { mobile: "+12025550124" },
    }),
    attachments_json: "[]",
  });
  insert(f.raw, "devices", {
    id: "scrub-device",
    user_email: customerEmail,
    account_user_id: subject,
    device_identifier: "synthetic-device",
    platform: "web_tv",
    device_name: "Synthetic",
    token_hash: "b".repeat(64),
    token_expires_at: "2099-01-01",
  });
  const deviceBefore = f.raw.prepare("SELECT * FROM devices WHERE id='scrub-device'").get();
  const identityBefore = f.raw
    .prepare("SELECT id,account_user_id,role,status FROM organization_memberships ORDER BY id")
    .all();
  assert.equal((await authorize()).response, null);
  applyScrub(f.raw);
  const once = f.raw.prepare("SELECT * FROM newsletter_preferences ORDER BY id").all();
  applyScrub(f.raw);
  assert.deepEqual(f.raw.prepare("SELECT * FROM newsletter_preferences ORDER BY id").all(), once);
  assert.deepEqual(
    f.raw
      .prepare("SELECT id,account_user_id,role,status FROM organization_memberships ORDER BY id")
      .all(),
    identityBefore,
  );
  assert.deepEqual(
    await newsletter.getNewsletterPreference({ ...principal, email: "" }, f.db),
    consentBefore,
  );
  assert.equal(
    (
      await newsletter.saveNewsletterPreference(
        input,
        "scrub-consent-request-001",
        { ...principal, email: "" },
        f.db,
      )
    ).replayed,
    true,
  );
  for (const table of ["organization_memberships", "newsletter_preferences"]) {
    const column = table === "organization_memberships" ? "user_email" : "email";
    assert.equal(f.raw.prepare(`SELECT count(*) n FROM ${table} WHERE ${column}<>''`).get().n, 0);
  }
  context = { ...context, user: { ...principal, email: "" } };
  assert.equal((await authorize()).response, null);
  context = {
    ...context,
    user: { ...principal, accountUserId: "trigger:other", email: customerEmail },
  };
  assert.equal((await authorize()).response.status, 403);
  assert.equal((await newsletter.getNewsletterPreference(context.user, f.db)).version, 0);
  context = { ...context, user: principal, canUseOwnerMembership: false };
  assert.equal((await authorize()).response.status, 403);
  assert.deepEqual(
    f.raw.prepare("SELECT * FROM devices WHERE id='scrub-device'").get(),
    Object.assign(Object.create(null), deviceBefore, { user_email: "" }),
  );
  assert.equal(
    f.raw.prepare("SELECT email FROM course_leads WHERE id='scrub-intake'").get().email,
    "",
  );
  const scrubbedApplication = f.raw
    .prepare("SELECT * FROM academy_instructor_applications_d1 WHERE lead_id='scrub-intake'")
    .get();
  assert.deepEqual(JSON.parse(scrubbedApplication.payload_json), applicationEvidence);
  assert.equal(scrubbedApplication.claim_token_hash, "a".repeat(64));
  assert.equal(scrubbedApplication.attachments_json, "[]");
  assert.deepEqual(f.raw.prepare("PRAGMA foreign_key_check").all(), []);
});

test("0247 clears accepted membership contacts without weakening scope, status or invitation guards", async (t) => {
  const f = await preScrubFixture(t);
  insert(f.raw, "channels", {
    id: "scrub-brand",
    organization_id: "org_tngo",
    slug: "scrub-brand",
    name: "Synthetic Brand",
    channel_type: "manufacturer",
    verification_status: "verified",
    publishing_status: "active",
  });
  insert(f.raw, "channel_studio_workspaces", {
    channel_id: "scrub-brand",
    organization_id: "org_tngo",
    status: "active",
    template_key: "standard_channel_v1",
    template_version: 1,
    terms_version: "channel_media_terms_v1",
    created_by: "trigger:owner",
    updated_by: "trigger:owner",
  });
  const service = await loadD1Module("lib/server/invitations.ts", f.deps);
  for (const [n, email] of [
    [1, customerEmail],
    [2, "second@privacy.invalid"],
  ]) {
    const invite = await service.issueInvitationInvite(
      f.db,
      { email, role: "brand", brand: "scrub-brand" },
      "trigger:owner",
    );
    // Preserve real legacy contact data for the 0247 scrub test, but bind the
    // intended subject explicitly rather than infer ownership from that contact.
    for (const [table, id] of [
      ["invitations", invite.id],
      [
        "channel_invitations",
        f.raw.prepare("SELECT channel_invitation_id id FROM invitations WHERE id=?").get(invite.id)
          .id,
      ],
    ])
      f.raw
        .prepare(
          "INSERT INTO account_identity_bindings(table_name,record_id,account_user_id,evidence_reference) VALUES(?,?,?,?)",
        )
        .run(table, id, `trigger:member${n}`, "fixture:reviewed-legacy");
    await service.acceptInvitationInvite(f.db, await f.sha256Hex(invite.token), {
      email,
      accountUserId: `trigger:member${n}`,
    });
  }
  const before = f.raw
    .prepare(
      "SELECT id,account_user_id,role,status,invitation_id,version FROM channel_memberships ORDER BY id",
    )
    .all();
  assert.equal(before.length, 2);
  applyScrub(f.raw);
  applyScrub(f.raw);
  assert.deepEqual(
    f.raw
      .prepare(
        "SELECT id,account_user_id,role,status,invitation_id,version FROM channel_memberships ORDER BY id",
      )
      .all(),
    before,
  );
  for (const [table, column] of [
    ["channel_memberships", "user_email"],
    ["channel_invitations", "invited_email"],
    ["invitations", "email"],
  ])
    assert.equal(f.raw.prepare(`SELECT count(*) n FROM ${table} WHERE ${column}<>''`).get().n, 0);
  const member = before[0];
  assert.throws(() =>
    f.raw
      .prepare("UPDATE channel_memberships SET channel_id='other',user_email='' WHERE id=?")
      .run(member.id),
  );
  assert.throws(() =>
    f.raw
      .prepare("UPDATE channel_invitations SET token_sha256=?,invited_email='' WHERE id=?")
      .run("e".repeat(64), member.invitation_id),
  );
  assert.throws(() =>
    f.raw.prepare("UPDATE channel_memberships SET status='invited' WHERE id=?").run(member.id),
  );
  f.raw
    .prepare(
      "UPDATE channel_memberships SET status='suspended',suspended_by='trigger:owner',suspended_at='2026-12-20',version=version+1 WHERE id=?",
    )
    .run(member.id);
  assert.equal(
    f.raw.prepare("SELECT status FROM channel_memberships WHERE id=?").get(member.id).status,
    "suspended",
  );
  assert.deepEqual(f.raw.prepare("PRAGMA foreign_key_check").all(), []);
});

test("real moderation route returns profile/report identity only and denies support/employee access", async (t) => {
  const f = await d1Fixture(t);
  const identity = await loadD1Module("lib/server/customer-context.ts");
  insert(f.raw, "organization_memberships", {
    id: "privacy-owner",
    organization_id: "org_tngo",
    user_email: actor,
    account_user_id: "trigger:moderator-owner",
    role: "owner",
    status: "active",
  });
  for (const [id, subject] of [
    ["privacy-reporter", "trigger:reporter"],
    ["privacy-target", accountUserId],
  ])
    insert(f.raw, "social_profiles", {
      id,
      account_user_id: subject,
      name: "Synthetic profile",
      type: "viewer",
      status: "active",
    });
  insert(f.raw, "social_reports", {
    id: "privacy-report",
    reporter_id: "privacy-reporter",
    target_type: "profile",
    target_id: "privacy-target",
    target_profile_id: "privacy-target",
    reason: "Spam",
    details: "Synthetic report",
    status: "pending",
    created_at: "2026-12-20",
  });
  insert(f.raw, "course_leads", {
    id: "moderation-contact",
    organization_id: "org_tngo",
    account_user_id: accountUserId,
    email: customerEmail,
    kind: "enquiry",
  });
  const route = await loadD1Module("app/api/social/[...path]/route.ts", {
    ...f.deps,
    ...identity,
    env: {},
  });
  const invoke = (user, canUseOwnerMembership) =>
    identity.withCustomerContext({ user, canUseOwnerMembership }, () =>
      route.GET(request("/api/social/moderation"), {
        params: Promise.resolve({ path: ["moderation"] }),
      }),
    );
  const ownerUser = { provider: "trigger", accountUserId: "trigger:moderator-owner", email: "" };
  const response = await invoke(ownerUser, true);
  assert.equal(response.status, 200, await response.clone().text());
  const body = await response.json();
  assert.equal(body.reports.length, 1);
  assert.equal(body.reports[0].target_profile_id, "privacy-target");
  assertNoContacts(body);
  for (const role of ["support", "moderator", "employee", "studio"])
    assert.equal(
      (await invoke({ ...ownerUser, accountUserId: `trigger:${role}` }, false)).status,
      403,
    );
  assert.equal((await invoke(null, false)).status, 401);
});

test("instructor intake must not reintroduce customer contacts into operational D1", async (t) => {
  const f = await d1Fixture(t);
  const service = await loadD1Module("lib/server/academy-instructor-applications.ts", {
    ...f.deps,
    env: {},
    notifyAcademyLead: async () => {},
    vaultExecutiveContact: async (_env, contact) => ({
      vaulted: true,
      termsVersion: contact.commsTermsVersion,
      consentedAt: "2026-12-20T00:00:00.000Z",
    }),
    sha256Hex: f.sha256Hex,
  });
  const result = await service.createInstructorApplication(
    {
      name: "Synthetic Instructor",
      email: customerEmail,
      phone: "+12025550123",
      country: "United States",
      channels: ["advanced-skills", "skills-and-training"],
      experience: "Twelve years of teaching experience.",
      credentials: "",
      certificationLinks: "https://example.invalid/cert",
      sampleVideoUrl: "https://example.invalid/video",
      socialLinks: "",
      agreed: "on",
      commsTermsAccepted: true,
      commsTermsVersion: "2026-12-20",
      alternateEmail: "alternate@privacy.invalid",
      alternatePhone: "+12025550124",
    },
    [],
    accountUserId,
  );
  const lead = f.raw.prepare("SELECT * FROM course_leads WHERE id=?").get(result.id);
  const application = f.raw
    .prepare("SELECT payload_json FROM academy_instructor_applications_d1 WHERE lead_id=?")
    .get(result.id);
  assert.equal(lead.account_user_id, accountUserId);
  assert.equal(lead.email, "", "Instructor intake must leave the contact column empty");
  assert.ok(
    !JSON.stringify(application).includes(customerEmail),
    "Customer email persisted inside application payload_json",
  );
  assert.ok(
    !JSON.stringify(application).includes("+12025550123"),
    "Customer phone persisted inside application payload_json",
  );
});

test("native vault ingest and purge reject every redirect and Location without forwarding", async (t) => {
  const { build } = await import("esbuild");
  const { createWorker, scriptManifest } = await import("./support/miniflare.mjs");
  const config = JSON.parse(read("dist/server/wrangler.json"));
  const { outputFiles } = await build({
    stdin: {
      contents: `import {vaultExecutiveContact,purgeExecutiveContact} from './lib/server/executive-contact-vault';
        export default {async fetch(request){try {
          const env={TNGO_VAULT_URL:'https://vault.privacy.test',TNGO_VAULT_INGEST_TOKEN:'synthetic-write-only-vault'};
          const input=await request.json();
          const result=request.method==='DELETE' ? await purgeExecutiveContact(env,input.accountUserId) : await vaultExecutiveContact(env,input);
          return Response.json(result);
        }catch(error){return Response.json({code:error.code},{status:error.status??500});}}};`,
      loader: "ts",
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
    format: "esm",
    platform: "browser",
  });
  let upstreamStatus = 200;
  let location = null;
  const calls = [];
  const worker = createWorker(
    {
      compatibilityDate: config.compatibility_date,
      compatibilityFlags: config.compatibility_flags,
      manifest: scriptManifest(outputFiles[0].text),
    },
    {
      host: "127.0.0.1",
      port: 0,
      cf: false,
      dev: {
        outboundService: {
          type: "fetcher",
          handler: async (request) => {
            // Count before validation so a mistakenly followed redirect cannot hide a second call.
            calls.push({ url: request.url, method: request.method });
            const expected =
              "https://vault.privacy.test/v1/tngo-vault/contacts" +
              (request.method === "DELETE" ? "/" + encodeURIComponent(accountUserId) : "");
            assert.equal(request.url, expected);
            assert.ok(["POST", "DELETE"].includes(request.method));
            assert.equal(request.headers.get("authorization"), "Bearer synthetic-write-only-vault");
            if (request.method === "POST") {
              const contact = await request.json();
              assert.equal(contact.accountUserId, accountUserId);
              assert.equal(contact.termsAccepted, true);
            } else assert.equal(await request.text(), "");
            return new Response(null, {
              status: upstreamStatus,
              headers: location === null ? {} : { location },
            });
          },
        },
      },
    },
  );
  t.after(() => worker.dispose());
  const { origin } = await worker.ready;
  const send = (method) =>
    fetch(origin, {
      method,
      body: JSON.stringify({
        accountUserId,
        email: customerEmail,
        phoneNumber: "+12025550123",
        commsTermsAccepted: true,
        commsTermsVersion: "2026-12-20",
        source: "web",
      }),
    });
  for (const method of ["POST", "DELETE"]) {
    for (const status of method === "DELETE" ? [204] : [200, 204]) {
      upstreamStatus = status;
      location = null;
      const before = calls.length;
      const response = await send(method);
      assert.equal(response.status, 200, await response.clone().text());
      assert.equal((await response.json())[method === "POST" ? "vaulted" : "purged"], true);
      assert.equal(calls.length, before + 1);
    }
    for (const [status, header] of [
      ...(method === "DELETE"
        ? [
            [200, null],
            [404, null],
          ]
        : []),
      ...[300, 301, 302, 303, 304, 305, 306, 307, 308, 399].map((status) => [status, null]),
      [301, "https://unapproved.privacy.test"],
      [307, "/different-path"],
      [200, "https://unapproved.privacy.test"],
      [204, "/different-path"],
      [404, "/different-path"],
    ]) {
      upstreamStatus = status;
      location = header;
      const before = calls.length;
      const response = await send(method);
      assert.equal(response.status, 503, `${method} ${status} Location=${header}`);
      assert.equal((await response.json()).code, "VAULT_UNAVAILABLE");
      assert.equal(
        calls.length,
        before + 1,
        "Never follow a redirect or forward the bearer/contact",
      );
    }
  }
});

test(
  "0247 executes and replays as an atomic native workerd D1 batch",
  { timeout: 180000 },
  async (t) => {
    const { createWorker, scriptManifest } = await import("./support/miniflare.mjs");
    const { mkdtemp, readdir, rm } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const { tmpdir } = await import("node:os");
    const state = await mkdtemp(join(tmpdir(), "tngo-pii-0247-"));
    const runtime = createWorker(
      {
        manifest: scriptManifest(
          'export default { fetch() { return new Response("isolated migration acceptance"); } }',
        ),
        env: { DB: { type: "d1", id: "privacy-0247" } },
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
    await db.prepare("CREATE TABLE local_privacy_identity(id INTEGER)").run();
    const file = (await readdir(state, { recursive: true })).find(
      (name) => name.endsWith(".sqlite") && !name.endsWith("metadata.sqlite"),
    );
    assert.ok(file);
    const raw = new DatabaseSync(join(state, file));
    try {
      raw.exec("PRAGMA foreign_keys=ON");
      for (const file of readdirSync(new URL("../drizzle/", import.meta.url))
        .filter((f) => /^\d{4}_.+\.sql$/.test(f) && Number(f.slice(0, 4)) < 247)
        .sort())
        raw.exec(read(`drizzle/${file}`));
      raw.exec(
        "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
      );
      insert(raw, "organization_memberships", {
        id: "native-owner",
        organization_id: "org_tngo",
        user_email: customerEmail,
        account_user_id: "trigger:native-owner",
        role: "owner",
        status: "active",
      });
      insert(raw, "channels", {
        id: "native-brand",
        organization_id: "org_tngo",
        slug: "native-brand",
        name: "Synthetic",
        channel_type: "manufacturer",
        verification_status: "verified",
        publishing_status: "active",
      });
      insert(raw, "channel_studio_workspaces", {
        channel_id: "native-brand",
        organization_id: "org_tngo",
        status: "active",
        terms_version: "channel_media_terms_v1",
        created_by: "trigger:native-owner",
        updated_by: "trigger:native-owner",
      });
      insert(raw, "channel_invitations", {
        id: "native-invite",
        organization_id: "org_tngo",
        channel_id: "native-brand",
        invited_email: customerEmail,
        role: "brand_admin",
        token_sha256: "a".repeat(64),
        status: "accepted",
        expires_at: "2099-01-01",
        invited_by: "trigger:native-owner",
        accepted_by: customerEmail,
        accepted_at: "2026-12-20",
      });
      insert(raw, "channel_memberships", {
        id: "native-member",
        organization_id: "org_tngo",
        channel_id: "native-brand",
        user_email: customerEmail,
        account_user_id: accountUserId,
        role: "brand_admin",
        status: "active",
        invitation_id: "native-invite",
        invited_by: "trigger:native-owner",
        invited_at: "2026-12-20",
        activated_by: "trigger:native-owner",
        activated_at: "2026-12-20",
      });
    } finally {
      raw.close();
    }
    const sql = read("drizzle/0247_zero_pii_operational_guard.sql")
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    const migrate = () => db.batch(sql.map((s) => db.prepare(s)));
    await migrate();
    await migrate();
    assert.equal(
      (
        await db
          .prepare("SELECT user_email FROM channel_memberships WHERE id='native-member'")
          .first()
      ).user_email,
      "",
    );
    assert.equal(
      (
        await db
          .prepare("SELECT account_user_id FROM channel_memberships WHERE id='native-member'")
          .first()
      ).account_user_id,
      accountUserId,
    );
    await assert.rejects(
      db
        .prepare("UPDATE channel_memberships SET channel_id='other' WHERE id='native-member'")
        .run(),
    );
    await db
      .prepare(
        "UPDATE channel_memberships SET status='suspended',suspended_by='trigger:native-owner',suspended_at='2026-12-20' WHERE id='native-member'",
      )
      .run();
    assert.equal(
      (await db.prepare("SELECT status FROM channel_memberships WHERE id='native-member'").first())
        .status,
      "suspended",
    );
    await db
      .prepare("UPDATE organization_memberships SET user_email=? WHERE id='native-owner'")
      .bind(customerEmail)
      .run();
    await assert.rejects(
      db.batch([
        ...sql.map((s) => db.prepare(s)),
        db.prepare("SELECT json('synthetic forced rollback')"),
      ]),
    );
    assert.equal(
      (
        await db
          .prepare("SELECT user_email FROM organization_memberships WHERE id='native-owner'")
          .first()
      ).user_email,
      customerEmail,
      "Failed atomic batch must not partially scrub contacts",
    );
    await migrate();
    assert.equal(
      (
        await db
          .prepare("SELECT user_email FROM organization_memberships WHERE id='native-owner'")
          .first()
      ).user_email,
      "",
    );
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
  },
);
