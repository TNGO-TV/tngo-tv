import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import ts from "typescript";
import { insert } from "./helpers/studios-fixture.mjs";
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

test("Studio owners HTTP response must obey the same vault boundary (auth-lane dependency)", async (t) => {
  const f = await d1Fixture(t);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES(?,'org_tngo',?,'owner','active')",
    )
    .run("synthetic-owner-membership", actor);
  const route = await loadD1Module("app/api/studio/owners/route.ts", {
    ...f.deps,
    requireStudioOwner: owner,
    env: {},
    configuredOwnerSubjects: () => [],
    clerkConfiguration: () => ({ enabled: true }),
    createClerkClient: () => ({ users: { getUserList: async () => ({ data: [] }) } }),
  });
  const response = await route.GET(request("/api/studio/owners"));
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.owners.length, 1, "An empty fixture must not pass the privacy gate");
  assertNoContacts(body);
});

test("0245 operational contact migration is present and journaled", () => {
  const journal = JSON.parse(read("drizzle/meta/_journal.json"));
  assert.ok(
    journal.entries.some((entry) => entry.tag === "0245_zero_pii_operational_guard"),
    "Migration cannot ship until email-keyed consumers and retention triggers are reconciled",
  );
  assert.ok(read("drizzle/0245_zero_pii_operational_guard.sql").trim());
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
    if (Number(file.slice(0, 4)) < 245) continue;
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
    { email: customerEmail, role: "brand", brand: channel.id },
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
        email: "second-member@privacy.invalid",
        role: "brand_viewer",
      }),
    }),
  );
  assert.equal(created.status, 201, await created.clone().text());
  const createdBody = await created.json();
  assert.equal(createdBody.invitation.status, "pending");
  assertNoContacts(createdBody);
  assert.ok(!JSON.stringify(createdBody).includes("second-member@privacy.invalid"));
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
