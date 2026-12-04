import { transpileFixture } from "./support/fixture-logger.mjs";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import ts from "typescript";

async function load(file, deps = {}) {
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8");
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements
    .filter((n) => !ts.isImportDeclaration(n) && !(ts.isExportDeclaration(n) && n.moduleSpecifier))
    .map((n) => n.getFullText(ast))
    .join("\n");
  const key = `__aa2_${crypto.randomUUID().replaceAll("-", "")}`;
  globalThis[key] = deps;
  const code = transpileFixture(
    `const {${Object.keys(deps).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } },
  ).outputText;
  try {
    return await import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
  } finally {
    delete globalThis[key];
  }
}
const request = (method, body, key = "aa2-request-key-123456") =>
  new Request("https://tngo.tv/api/aa2", {
    method,
    headers: {
      origin: "https://tngo.tv",
      "content-type": "application/json",
      "idempotency-key": key,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
const context = (params) => ({ params: Promise.resolve(params) });
async function fixture(t) {
  const raw = new DatabaseSync(":memory:");
  t.after(() => raw.close());
  raw.exec("PRAGMA foreign_keys=ON");
  for (const name of (await readdir(new URL("../drizzle/", import.meta.url)))
    .filter((n) => /^\d.*\.sql$/.test(n))
    .sort())
    raw.exec(await readFile(new URL(`../drizzle/${name}`, import.meta.url), "utf8"));
  raw.exec(
    "INSERT INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform'); INSERT INTO organization_memberships(id,organization_id,user_email,role,status) VALUES('owner','org_tngo','owner@tngo.test','owner','active'); INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('subject','org_tngo','firearms-101','Firearms 101','platform','verified','active')",
  );
  for (const n of ["a", "b"])
    raw.exec(`
    INSERT INTO channels(id,organization_id,slug,name,channel_type,verification_status,publishing_status) VALUES('instructor_${n}','org_tngo','instructor-${n}','Instructor ${n}','instructor','verified','active');
    INSERT INTO channel_studio_workspaces(channel_id,organization_id,status,terms_version,created_by,updated_by) VALUES('instructor_${n}','org_tngo','active','channel_media_terms_v1','owner@tngo.test','owner@tngo.test');
    INSERT INTO academy_instructor_profiles(channel_id,organization_id,display_name,created_by,updated_by) VALUES('instructor_${n}','org_tngo','Instructor ${n}','owner@tngo.test','owner@tngo.test');
    UPDATE academy_instructor_profiles SET verification_status='verified',verification_evidence_json='{}',verification_evidence_sha256='${"d".repeat(64)}',verified_by='owner@tngo.test',verified_at=CURRENT_TIMESTAMP,status='active',version=2 WHERE channel_id='instructor_${n}';
    INSERT INTO programmes(id,organization_id,channel_id,slug,title,classification,rights_confirmed,created_by) VALUES('course_${n}','org_tngo','subject','course-${n}','Course ${n}','education',1,'owner@tngo.test');
    INSERT INTO academy_courses(programme_id,organization_id,academy_channel_id,instructor_channel_id,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('course_${n}','org_tngo','subject','instructor_${n}','create-${n}','${"a".repeat(64)}','owner@tngo.test','owner@tngo.test');
    INSERT INTO academy_modules(id,organization_id,course_id,slug,title,sort_order,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('module_${n}','org_tngo','course_${n}','module-${n}','Module ${n}',0,'module-${n}','${"b".repeat(64)}','owner@tngo.test','owner@tngo.test');
    INSERT INTO episodes(id,organization_id,programme_id,slug,title,status,created_by) VALUES('lesson_${n}','org_tngo','course_${n}','lesson-${n}','Lesson ${n}','draft','owner@tngo.test');
    INSERT INTO academy_lessons(episode_id,organization_id,course_id,module_id,lesson_type,article_body,sort_order,create_idempotency_key,create_request_sha256,created_by,updated_by) VALUES('lesson_${n}','org_tngo','course_${n}','module_${n}','article','Private article ${n}',0,'lesson-${n}','${"c".repeat(64)}','owner@tngo.test','owner@tngo.test');
  `);
  raw.exec(
    `INSERT INTO channel_invitations(id,organization_id,channel_id,invited_email,role,token_sha256,status,expires_at,invited_by,accepted_by,accepted_at) VALUES('invite_a','org_tngo','instructor_a','editor@tngo.test','brand_editor','${"e".repeat(64)}','accepted','2099-01-01','owner@tngo.test','editor@tngo.test',CURRENT_TIMESTAMP)`,
  );
  raw.exec(
    "INSERT INTO channel_memberships(id,invitation_id,organization_id,channel_id,user_email,account_user_id,role,status,invited_at,invited_by,activated_by,activated_at) VALUES('member_a','invite_a','org_tngo','instructor_a','editor@tngo.test','clerk:editor','brand_editor','active',CURRENT_TIMESTAMP,'owner@tngo.test','owner@tngo.test',CURRENT_TIMESTAMP)",
  );
  let beforeBatch = null;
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
      return { meta: raw.prepare(this.sql).run(...this.args) };
    }
  }
  const db = {
    prepare: (sql) => new Statement(sql),
    async batch(statements) {
      if (beforeBatch) {
        const fn = beforeBatch;
        beforeBatch = null;
        fn();
      }
      raw.exec("BEGIN IMMEDIATE");
      try {
        const results = [];
        for (const s of statements) results.push(await s.run());
        raw.exec("COMMIT");
        return results;
      } catch (e) {
        raw.exec("ROLLBACK");
        throw e;
      }
    },
  };
  // Provider identity is supplied; real Academy access helpers, handlers and migrated SQL execute.
  const principal = {
    actor: "owner@tngo.test",
    accountUserId: "clerk:owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
  };
  const cryptoHelpers = await load("lib/server/crypto.ts");
  const req = await load("lib/server/request.ts", {
    getD1: () => db,
    getCustomerContext: () => null,
    ...cryptoHelpers,
  });
  const brand = await load("lib/server/brand-studio.ts", {
    ...cryptoHelpers,
    ...req,
    getD1: () => db,
  });
  const academy = await load("lib/server/academy-studio.ts", {
    ...brand,
    ...req,
    getD1: () => db,
    ownerIdentityAllowed: () => principal.isOwner,
    actorEmail: () => principal.actor,
    actorUserId: () => principal.accountUserId,
  });
  const deps = {
    AcademyStudioInputError: brand.BrandStudioInputError,
    readAcademyStudioJson: brand.readBoundedJson,
    getD1: () => db,
    ...cryptoHelpers,
    ...req,
    ...brand,
    ...academy,
    ...(await load("lib/domain/academy.ts")),
    requireAcademyStudio: async () => ({ principal, response: null }),
    stripeTestConfigurationStatus: () => ({ checkoutConfigured: false }),
  };
  return {
    raw,
    db,
    principal,
    route: (file) => load(file, deps),
    race: (fn) => {
      beforeBatch = fn;
    },
    asEditor: () => {
      principal.isOwner = false;
      principal.actor = "editor@tngo.test";
      principal.accountUserId = "clerk:editor";
      principal.channels = [{ channelId: "instructor_a", role: "brand_editor" }];
    },
  };
}
const opportunityPayload = {
  title: "Fixture opportunity",
  description: "Private isolated sponsorship opportunity.",
  opportunityType: "sponsorship",
  placementKey: "course_intro",
  academyChannelId: "subject",
};
async function createOpportunity(f, payload = opportunityPayload, key) {
  const r = await f.route("app/api/academy-studio/opportunities/route.ts");
  return r.POST(request("POST", payload, key));
}

test("opportunity create is private, exact-retry safe and owner-only; open is audited and atomic", async (t) => {
  const f = await fixture(t);
  const created = await createOpportunity(f);
  assert.equal(created.status, 201);
  const id = (await created.json()).opportunity.id;
  assert.equal((await createOpportunity(f)).status, 200);
  assert.equal(
    (await createOpportunity(f, { ...opportunityPayload, title: "Changed title" })).status,
    409,
  );
  const row = () =>
    f.raw
      .prepare(
        "SELECT status,version,automatic_activation,brand_channel_id FROM academy_marketing_opportunities WHERE id=?",
      )
      .get(id);
  assert.equal(row().status, "draft");
  assert.equal(row().automatic_activation, 0);
  assert.equal(row().brand_channel_id, null);
  const route = await f.route("app/api/academy-studio/opportunities/[opportunityId]/route.ts");
  const open = () =>
    route.PATCH(
      request("PATCH", { action: "open", expectedVersion: 1 }),
      context({ opportunityId: id }),
    );
  assert.equal((await open()).status, 200);
  assert.equal(row().status, "open");
  assert.equal(row().version, 2);
  assert.equal((await open()).status, 200);
  assert.equal(
    (
      await route.PATCH(
        request("PATCH", { action: "open", expectedVersion: 1 }, "different-retry-key-123"),
        context({ opportunityId: id }),
      )
    ).status,
    409,
  );
  const audits = f.raw
    .prepare(
      "SELECT payload_json FROM audit_events WHERE action='academy.marketing_opportunity.opened'",
    )
    .all();
  assert.equal(audits.length, 1);
  assert.equal(JSON.parse(audits[0].payload_json).academyChannelId, "subject");
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM channel_audit_events").get().n, 0);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM outbox_events").get().n, 0);
  f.asEditor();
  assert.equal((await createOpportunity(f, opportunityPayload, "other-key-123456")).status, 403);
  assert.equal((await open()).status, 403);
});

test("lesson edit persists atomically, rejects stale/foreign scope and rolls back SQL failure", async (t) => {
  const f = await fixture(t);
  const route = await f.route("app/api/academy-studio/lessons/[lessonId]/route.ts");
  const edit = (body, id = "lesson_a") =>
    route.PATCH(request("PATCH", body), context({ lessonId: id }));
  const payload = {
    expectedVersion: 1,
    expectedCourseVersion: 1,
    title: "Updated lesson",
    articleBody: "Updated private body",
    status: "ready",
  };
  assert.equal((await edit(payload)).status, 200);
  assert.equal((await edit(payload)).status, 409);
  assert.equal(
    f.raw.prepare("SELECT title FROM episodes WHERE id='lesson_a'").get().title,
    "Updated lesson",
  );
  f.raw.exec(
    "CREATE TRIGGER aa2_fail_episode BEFORE UPDATE ON episodes BEGIN SELECT RAISE(ABORT,'fixture failure'); END",
  );
  assert.notEqual(
    (
      await edit({
        ...payload,
        expectedVersion: 2,
        expectedCourseVersion: 2,
        title: "Must roll back",
      })
    ).status,
    200,
  );
  assert.equal(
    f.raw.prepare("SELECT version FROM academy_courses WHERE programme_id='course_a'").get()
      .version,
    2,
  );
  f.raw.exec("DROP TRIGGER aa2_fail_episode");
  f.asEditor();
  assert.equal(
    (await edit({ ...payload, expectedVersion: 1, expectedCourseVersion: 1 }, "lesson_b")).status,
    404,
  );
});

test("lesson edit losing a lesson-version race changes neither course nor episode", async (t) => {
  const f = await fixture(t);
  const route = await f.route("app/api/academy-studio/lessons/[lessonId]/route.ts");
  f.race(() =>
    f.raw.exec(
      "UPDATE academy_lessons SET description='Concurrent edit',version=version+1 WHERE episode_id='lesson_a'",
    ),
  );
  const r = await route.PATCH(
    request("PATCH", {
      expectedVersion: 1,
      expectedCourseVersion: 1,
      title: "Losing title",
      status: "ready",
    }),
    context({ lessonId: "lesson_a" }),
  );
  assert.equal(r.status, 409);
  assert.equal(
    f.raw.prepare("SELECT version FROM academy_courses WHERE programme_id='course_a'").get()
      .version,
    1,
  );
  assert.equal(
    f.raw.prepare("SELECT title FROM episodes WHERE id='lesson_a'").get().title,
    "Lesson a",
  );
});

test("session projection limits private curriculum to exact active memberships and owner sees both", async (t) => {
  const f = await fixture(t);
  const route = await f.route("app/api/academy-studio/session/route.ts");
  const get = async () => {
    const r = await route.GET(request("GET"));
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    return r.json();
  };
  assert.equal((await get()).courses.length, 2);
  f.asEditor();
  let body = await get();
  assert.deepEqual(
    body.courses.map((c) => c.id),
    ["course_a"],
  );
  assert.deepEqual(
    body.lessons.map((l) => l.id),
    ["lesson_a"],
  );
  assert.doesNotMatch(JSON.stringify(body), /Private article b/);
  f.principal.accountUserId = "clerk:other";
  assert.equal((await get()).courses.length, 0);
  f.principal.accountUserId = "clerk:editor";
  f.raw.exec(
    "UPDATE channel_memberships SET status='revoked',revoked_by='owner@tngo.test',revoked_at=CURRENT_TIMESTAMP,revocation_reason='fixture',version=version+1 WHERE id='member_a'",
  );
  body = await get();
  assert.equal(body.courses.length, 0);
  assert.equal(body.lessons.length, 0);
});

test("opportunity audit failure rolls back opening and same request succeeds on retry", async (t) => {
  const f = await fixture(t);
  const created = await createOpportunity(f, { ...opportunityPayload, courseId: "course_a" });
  assert.equal(created.status, 201);
  const id = (await created.json()).opportunity.id;
  const route = await f.route("app/api/academy-studio/opportunities/[opportunityId]/route.ts");
  const open = (body = { action: "open", expectedVersion: 1 }) =>
    route.PATCH(request("PATCH", body), context({ opportunityId: id }));
  assert.equal((await open({ action: "open", expectedVersion: 0 })).status, 409);
  assert.equal((await open({ action: "activate", expectedVersion: 1 })).status, 400);
  assert.equal(
    (await open({ action: "open", expectedVersion: 1, brandChannelId: "fake" })).status,
    400,
  );
  f.raw.exec(
    "CREATE TRIGGER aa2_fail_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'fixture audit failure'); END",
  );
  assert.equal((await open()).status, 500);
  assert.equal(
    f.raw.prepare("SELECT status FROM academy_marketing_opportunities WHERE id=?").get(id).status,
    "draft",
  );
  f.raw.exec("DROP TRIGGER aa2_fail_audit");
  assert.equal((await open()).status, 200);
  assert.equal(f.raw.prepare("SELECT count(*) AS n FROM audit_events").get().n, 1);
});

test("opportunity session projection exposes open global and own-course items, never other-course or drafts", async (t) => {
  const f = await fixture(t);
  const ids = [];
  for (const [i, courseId] of [
    [0, undefined],
    [1, "course_a"],
    [2, "course_b"],
    [3, "course_a"],
  ]) {
    const created = await createOpportunity(
      f,
      { ...opportunityPayload, courseId, placementKey: `fixture_${i}` },
      `aa2-opportunity-${i}-123456`,
    );
    assert.equal(created.status, 201);
    const id = (await created.json()).opportunity.id;
    ids.push(id);
    if (i < 3) {
      const route = await f.route("app/api/academy-studio/opportunities/[opportunityId]/route.ts");
      assert.equal(
        (
          await route.PATCH(
            request("PATCH", { action: "open", expectedVersion: 1 }),
            context({ opportunityId: id }),
          )
        ).status,
        200,
      );
    }
  }
  const route = await f.route("app/api/academy-studio/session/route.ts");
  f.asEditor();
  const r = await route.GET(request("GET"));
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(body.opportunities.map((o) => o.id).sort(), ids.slice(0, 2).sort());
});

test("lesson edit losing a course-version race leaves curriculum untouched", async (t) => {
  const f = await fixture(t);
  const route = await f.route("app/api/academy-studio/lessons/[lessonId]/route.ts");
  f.race(() =>
    f.raw.exec(
      "UPDATE academy_courses SET short_description='Concurrent course edit',version=version+1 WHERE programme_id='course_a'",
    ),
  );
  const r = await route.PATCH(
    request("PATCH", {
      expectedVersion: 1,
      expectedCourseVersion: 1,
      title: "Losing title",
      status: "ready",
    }),
    context({ lessonId: "lesson_a" }),
  );
  assert.equal(r.status, 409);
  assert.equal(
    f.raw.prepare("SELECT version FROM academy_lessons WHERE episode_id='lesson_a'").get().version,
    1,
  );
  assert.equal(
    f.raw.prepare("SELECT title FROM episodes WHERE id='lesson_a'").get().title,
    "Lesson a",
  );
});
