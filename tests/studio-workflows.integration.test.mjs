import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

async function load(file, dependencies = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter(
      (node) =>
        !ts.isImportDeclaration(node) && !(ts.isExportDeclaration(node) && node.moduleSpecifier),
    )
    .map((node) => node.getFullText(ast))
    .join("\n");
  const key = `__cp4_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = dependencies;
  const js = transpileFixture(
    `const {${Object.keys(dependencies).join(",")}} = globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}

async function fixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const file of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((name) => /^\d.*\.sql$/.test(name))
    .sort())
    raw.exec(await readFile(new URL(`../drizzle/${file}`, import.meta.url), "utf8"));
  raw.exec(
    "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
  );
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
    async all() {
      return { results: raw.prepare(this.sql).all(...this.args) };
    }
    async run() {
      return { success: true, meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = {
    withSession(hint) {
      assert.equal(hint, "first-primary");
      return db;
    },
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const requestHelpers = await load("lib/server/request.ts", {
    getD1: () => db,
    getCustomerContext: () => ({ user: { accountUserId: "clerk:user_owner" } }),
    ...cryptoHelpers,
  });
  const auth = { actor: "owner@tngo.test", organizationId: "org_tngo" };
  const dependencies = {
    getD1: () => db,
    ...cryptoHelpers,
    ...requestHelpers,
    requireStudioOwner: async (request, options) => {
      const denied = options?.sameOrigin && requestHelpers.requireSameOrigin(request);
      return denied ? { response: denied } : auth;
    },
  };
  return {
    raw,
    db,
    auth,
    dependencies,
    route: (file, extra = {}) => load(file, { ...dependencies, ...extra }),
  };
}
const request = (method, body, headers = {}) =>
  new Request("https://tngo.tv/api/test", {
    method,
    headers: { origin: "https://tngo.tv", "content-type": "application/json", ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const context = (params) => ({ params: Promise.resolve(params) });

test("TV activation hashes codes, throttles polls, approves once and denies expired or revoked device credentials", async (t) => {
  const f = await fixture(t);
  const create = await f.route("app/api/v1/device-authorizations/route.ts");
  const approve = await f.route("app/api/v1/device-authorizations/approve/route.ts");
  const poll = await f.route("app/api/v1/device-authorizations/[deviceCode]/route.ts");
  const secret = f.dependencies.randomToken(32);
  const payload = {
    deviceId: "cp4-tv",
    platform: "web_tv",
    deviceTokenHash: await f.dependencies.sha256Hex(secret),
  };
  const response = await create.POST(request("POST", payload));
  assert.equal(response.status, 201);
  const codes = await response.json();
  const ctx = context({ deviceCode: codes.deviceCode });
  const row = f.raw.prepare("SELECT * FROM device_authorizations").get();
  assert.notEqual(row.device_code_hash, codes.deviceCode);
  assert.equal((await poll.GET(request("GET"), ctx)).status, 200);
  assert.equal((await poll.GET(request("GET"), ctx)).status, 429);
  assert.equal(
    (
      await approve.POST(
        request("POST", { userCode: codes.userCode }, { origin: "https://other.test" }),
      )
    ).status,
    403,
  );
  assert.equal((await approve.POST(request("POST", { userCode: codes.userCode }))).status, 200);
  assert.equal((await approve.POST(request("POST", { userCode: codes.userCode }))).status, 409);
  assert.equal((await (await poll.GET(request("GET"), ctx)).json()).status, "approved");
  const viewerRequest = request("GET", undefined, { authorization: `Bearer ${secret}` });
  assert.equal(
    (await f.dependencies.resolveViewer(viewerRequest)).accountUserId,
    "clerk:user_owner",
  );
  f.raw.exec("UPDATE devices SET status='revoked'");
  assert.equal(await f.dependencies.resolveViewer(viewerRequest), null);
  f.raw.exec("UPDATE devices SET status='active',token_expires_at='2000-01-01T00:00:00Z'");
  assert.equal(await f.dependencies.resolveViewer(viewerRequest), null);
  const next = await (
    await create.POST(request("POST", { ...payload, deviceId: "expired-tv" }))
  ).json();
  f.raw.exec(
    "UPDATE device_authorizations SET expires_at='2000-01-01T00:00:00Z' WHERE status='pending'",
  );
  assert.equal((await approve.POST(request("POST", { userCode: next.userCode }))).status, 410);
  assert.equal(
    (await poll.GET(request("GET"), context({ deviceCode: next.deviceCode }))).status,
    410,
  );
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM devices").get().n, 1);
});

test("partner draft, explicit placement, pause and delete keep public projection and atomic audit consistent", async (t) => {
  const f = await fixture(t);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,role,status,account_user_id) VALUES('partner_owner','org_tngo',?,'owner','active','clerk:user_owner')",
    )
    .run(f.auth.actor);
  const domain = await load("lib/domain/partner-messages.ts");
  const service = await load("lib/server/partner-messages.ts");
  const create = await f.route("app/api/studio/partner-messages/route.ts", {
    ...domain,
    ...service,
  });
  const update = await f.route("app/api/studio/partner-messages/[messageId]/route.ts", {
    ...domain,
    ...service,
  });
  const publicRoute = await f.route("app/api/v1/partners/home/route.ts", domain);
  const payload = {
    ...domain.housePartnerMessages[0],
    internalName: "CP4 isolated placement",
    paidPlacement: true,
    status: "draft",
  };
  const submit = (body) =>
    create.POST(request("POST", body, { "idempotency-key": "cp4-partner-key" }));
  const created = await submit(payload);
  assert.equal(created.status, 201);
  const { message } = await created.json();
  const ctx = context({ messageId: message.id });
  assert.equal((await submit(payload)).status, 200);
  assert.equal((await submit({ ...payload, headline: "Conflicting retry" })).status, 409);
  const publicMessages = async () =>
    (await (await publicRoute.GET(request("GET"))).json()).messages;
  assert.equal((await publicMessages()).length, 0);
  assert.equal(
    (
      await update.PATCH(
        request("PATCH", { version: 1, status: "active", publicationConfirmed: true }),
        ctx,
      )
    ).status,
    200,
  );
  assert.equal((await publicMessages())[0].id, message.id);
  assert.equal((await publicMessages())[0].paidPlacement, true);
  assert.equal(
    (await update.PATCH(request("PATCH", { version: 1, status: "paused" }), ctx)).status,
    409,
  );
  f.raw.exec(
    "CREATE TRIGGER cp4_fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  await assert.rejects(
    () => update.PATCH(request("PATCH", { version: 2, status: "paused" }), ctx),
    /fixture audit failure/,
  );
  assert.equal((await publicMessages())[0].id, message.id);
  f.raw.exec("DROP TRIGGER cp4_fail_audit");
  assert.equal(
    (await update.PATCH(request("PATCH", { version: 2, status: "paused" }), ctx)).status,
    200,
  );
  assert.equal((await publicMessages()).length, 0);
  assert.equal((await update.DELETE(request("DELETE", { version: 3 }), ctx)).status, 204);
  assert.equal((await update.GET(request("GET"), ctx)).status, 404);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events").get().n, 4);
});

test("owner denial stops partner and device approval handlers before writes", async (t) => {
  const f = await fixture(t);
  f.auth.response = new Response("Denied", { status: 403 });
  for (const [file, method, params] of [
    ["app/api/studio/partner-messages/route.ts", "POST", {}],
    [
      "app/api/studio/partner-messages/[messageId]/route.ts",
      "PATCH",
      { messageId: "partner_guessed" },
    ],
    [
      "app/api/studio/partner-messages/[messageId]/route.ts",
      "DELETE",
      { messageId: "partner_guessed" },
    ],
    ["app/api/v1/device-authorizations/approve/route.ts", "POST", {}],
  ]) {
    const route = await f.route(file);
    assert.equal((await route[method](request(method, {}), context(params))).status, 403);
  }
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events").get().n, 0);
});

test("instructor approval is explicit, audited, repeatable and does not publish courses", async (t) => {
  const f = await fixture(t);
  f.raw
    .prepare(
      "INSERT INTO organization_memberships(id,organization_id,user_email,role,status,account_user_id) VALUES('cp4_owner','org_tngo',?,'owner','active','clerk:user_owner')",
    )
    .run(f.auth.actor);
  const channelId = "channel_instructor_" + "a".repeat(24);
  f.raw
    .prepare(
      "INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES(?,'org_tngo','cp4-instructor','Fixture instructor','instructor','pending','draft')",
    )
    .run(channelId);
  f.raw
    .prepare(
      "INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,template_key,template_version,terms_version,created_by,updated_by) VALUES(?,'org_tngo','active','standard_channel_v1',1,'channel_media_terms_v1',?,?)",
    )
    .run(channelId, f.auth.actor, f.auth.actor);
  const brand = await load("lib/server/brand-studio.ts", f.dependencies);
  const academy = await load("lib/server/academy-studio.ts", { ...f.dependencies, ...brand });
  const route = await f.route("app/api/academy-studio/instructors/[channelId]/review/route.ts", {
    ...brand,
    ...academy,
    AcademyStudioInputError: brand.BrandStudioInputError,
    readAcademyStudioJson: brand.readBoundedJson,
    requireAcademyOwner: f.dependencies.requireStudioOwner,
  });
  const ctx = context({ channelId });
  const payload = {
    action: "approve",
    displayName: "Fixture instructor",
    headline: "Isolated CP4 test",
  };
  const approve = (body) =>
    route.POST(request("POST", body, { "idempotency-key": "cp4-instructor-review-key" }), ctx);
  assert.equal((await approve({ ...payload, action: "publish" })).status, 400);
  f.raw.exec(
    "CREATE TRIGGER cp4_fail_channel_audit BEFORE INSERT ON channel_audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await approve(payload)).status, 500);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM academy_instructor_profiles").get().n, 0);
  f.raw.exec("DROP TRIGGER cp4_fail_channel_audit");
  const response = await approve(payload);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).publication.coursePublished, false);
  assert.equal((await (await approve(payload)).json()).idempotent, true);
  assert.equal((await approve({ ...payload, displayName: "Changed instructor" })).status, 409);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events").get().n, 1);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM courses").get().n, 0);
  f.raw.exec("UPDATE channel_studio_workspaces SET status='suspended',version=version+1");
  assert.equal((await approve(payload)).status, 404);
});
