import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");

async function openMigratedDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const migrations = (await readdir(migrationRoot))
    .filter((name) => /^\d{4}_.+\.sql$/.test(name))
    .sort();
  for (const name of migrations) {
    const source = await readFile(path.join(migrationRoot, name), "utf8");
    for (const statement of source
      .split("--> statement-breakpoint")
      .map((value) => value.trim())
      .filter(Boolean)) {
      db.exec(statement);
    }
  }
  return db;
}

function seedDraftCourse(db) {
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_tngo', 'tngo', 'TNGO', 'platform');
    INSERT INTO organization_memberships (id, organization_id, user_email, role, status)
    VALUES ('owner_membership', 'org_tngo', 'owner@tngo.test', 'owner', 'active');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('channel_academy', 'org_tngo', 'firearms-101', 'Firearms 101', 'platform', 'verified', 'active');
    INSERT INTO programmes
      (id, organization_id, channel_id, slug, title, classification, rights_confirmed, created_by)
    VALUES
      ('course_cas', 'org_tngo', 'channel_academy', 'course-cas', 'Course CAS',
       'education', 1, 'owner@tngo.test');
    INSERT INTO academy_courses
      (programme_id, organization_id, academy_channel_id, create_idempotency_key,
       create_request_sha256, created_by, updated_by)
    VALUES
      ('course_cas', 'org_tngo', 'channel_academy', 'course-cas-create',
       '${"a".repeat(64)}', 'owner@tngo.test', 'owner@tngo.test');
  `);
}

function claimAndCreateModule(
  db,
  { mutationId, moduleId, idempotencyKey, requestHash, expectedVersion = 1 },
) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const course = db
      .prepare(`
        UPDATE academy_courses
        SET updated_by=?, updated_at=?, last_mutation_id=?, version=version+1
        WHERE organization_id='org_tngo' AND programme_id=?
          AND status='draft' AND version=?
      `)
      .run(
        "owner@tngo.test",
        "2026-09-04T12:00:00.000Z",
        mutationId,
        "course_cas",
        expectedVersion,
      );
    const moduleResult = db
      .prepare(`
        INSERT INTO academy_modules
          (id, organization_id, course_id, slug, title, description, sort_order, status,
           create_idempotency_key, create_request_sha256, created_by, updated_by, version,
           created_at, updated_at)
        SELECT ?, 'org_tngo', 'course_cas', ?, ?, '', 10, 'draft', ?, ?,
               'owner@tngo.test', 'owner@tngo.test', 1,
               '2026-09-04T12:00:00.000Z', '2026-09-04T12:00:00.000Z'
        WHERE EXISTS (
          SELECT 1 FROM academy_courses
          WHERE programme_id='course_cas' AND version=? AND last_mutation_id=?
        )
      `)
      .run(
        moduleId,
        moduleId,
        moduleId,
        idempotencyKey,
        requestHash,
        expectedVersion + 1,
        mutationId,
      );
    db.exec("COMMIT");
    return {
      courseChanges: Number(course.changes),
      moduleChanges: Number(moduleResult.changes),
    };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

test("Version 48 CAS claim prevents a losing request from committing a phantom module", async () => {
  const db = await openMigratedDatabase();
  seedDraftCourse(db);
  try {
    const winner = claimAndCreateModule(db, {
      mutationId: "mutation_winner",
      moduleId: "module_winner",
      idempotencyKey: "module-winner-key",
      requestHash: "b".repeat(64),
    });
    const loser = claimAndCreateModule(db, {
      mutationId: "mutation_loser",
      moduleId: "module_phantom",
      idempotencyKey: "module-loser-key",
      requestHash: "c".repeat(64),
    });

    assert.deepEqual(winner, { courseChanges: 1, moduleChanges: 1 });
    assert.deepEqual(loser, { courseChanges: 0, moduleChanges: 0 });
    assert.deepEqual(
      { ...db.prepare(`
        SELECT version, last_mutation_id AS mutationId
        FROM academy_courses WHERE programme_id='course_cas'
      `).get() },
      { version: 2, mutationId: "mutation_winner" },
    );
    assert.deepEqual(
      db.prepare("SELECT id FROM academy_modules ORDER BY id").all().map((row) => ({ ...row })),
      [{ id: "module_winner" }],
    );

    const replay = db
      .prepare(`
        SELECT id, create_request_sha256 AS requestHash
        FROM academy_modules
        WHERE organization_id='org_tngo' AND created_by=? AND create_idempotency_key=?
      `)
      .get("owner@tngo.test", "module-winner-key");
    assert.deepEqual({ ...replay }, {
      id: "module_winner",
      requestHash: "b".repeat(64),
    });
    assert.equal(
      db.prepare("SELECT count(*) AS count FROM academy_modules").get().count,
      1,
      "a successful retry lookup must not create another module or advance the course",
    );
  } finally {
    db.close();
  }
});

test("all four Academy Studio curriculum mutations gate dependent writes with the request claim", async () => {
  const routePaths = [
    "app/api/academy-studio/courses/[courseId]/modules/route.ts",
    "app/api/academy-studio/courses/[courseId]/lessons/route.ts",
    "app/api/academy-studio/courses/[courseId]/route.ts",
    "app/api/academy-studio/lessons/[lessonId]/route.ts",
  ];
  for (const routePath of routePaths) {
    const source = await readFile(path.join(projectRoot, routePath), "utf8");
    assert.ok(
      (source.match(/last_mutation_id=\?/g) ?? []).length >= 2,
      `${routePath} must both claim and consume a request-scoped mutation id`,
    );
    assert.match(source, /mutationId/);
  }
});

test("course resource edits persist through the actual route and enter the review snapshot", async () => {
  const ts = (await import("typescript")).default;
  async function load(relative, dependencies = {}) {
    const source = await readFile(path.join(projectRoot, relative), "utf8");
    const parsed = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, true);
    const body = parsed.statements.filter((node) => !ts.isImportDeclaration(node)).map((node) => node.getFullText(parsed)).join("\n");
    const key = `__resources_${crypto.randomUUID().replaceAll("-", "")}`;
    globalThis[key] = dependencies;
    const js = ts.transpileModule(`const {${Object.keys(dependencies).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); }
    finally { delete globalThis[key]; }
  }
  const raw = await openMigratedDatabase();
  seedDraftCourse(raw);
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async first() { return raw.prepare(this.sql).get(...this.args) ?? null; }
    async all() { return { results: raw.prepare(this.sql).all(...this.args) }; }
  }
  const db = { prepare: (sql) => new Statement(sql), async batch(statements) {
    raw.exec("BEGIN");
    try { const results = statements.map((statement) => ({ meta: { changes: raw.prepare(statement.sql).run(...statement.args).changes } })); raw.exec("COMMIT"); return results; }
    catch (error) { raw.exec("ROLLBACK"); throw error; }
  } };
  class InputError extends Error { constructor(code, message, status = 400) { super(message); this.status = status; } }
  const domain = await load("lib/domain/academy.ts");
  const route = await load("app/api/academy-studio/courses/[courseId]/route.ts", {
    ...domain, getD1: () => db, AcademyStudioInputError: InputError,
    academyStudioError: (error) => Response.json({ error: error.message }, { status: error.status ?? 500 }),
    readAcademyStudioJson: (req) => req.json(),
    requireAcademyCourse: async () => ({ response: null, principal: { actor: "owner@tngo.test", isOwner: true }, course: { version: raw.prepare("SELECT version FROM academy_courses").get().version, status: "draft" } }),
  });
  const workflow = await load("lib/server/academy-workflow.ts", { getD1: () => db });
  const brief = { title: "Course resources", shortDescription: "A complete course description for this fixture.", description: "Fixture only", outcomes: [], audience: "Fixture audience", prerequisites: "Prior enrollment", level: "all_levels", accessModel: "free", priceMinor: 0, currency: "USD", estimatedDurationMinutes: 10 };
  async function edit(input) { return route.PATCH(new Request("https://tngotv.com/api/academy-studio/courses/course_cas", { method: "PATCH", body: JSON.stringify({ ...brief, ...input }) }), { params: Promise.resolve({ courseId: "course_cas" }) }); }
  try {
    const initial = await workflow.academyWorkflowSnapshot("course_cas", db);
    assert.equal("essentials" in initial.course, false, "empty fields preserve legacy snapshot shape");
    assert.equal((await edit({ expectedVersion: 1, essentials: "Course workbook", recommendedTools: "Optional notebook" })).status, 200);
    const snapshot = await workflow.academyWorkflowSnapshot("course_cas", db);
    assert.equal(snapshot.course.essentials, "Course workbook");
    assert.equal(snapshot.course.recommendedTools, "Optional notebook");
    assert.equal((await edit({ expectedVersion: 2 })).status, 200);
    assert.equal(raw.prepare("SELECT recommended_tools FROM academy_courses").get().recommended_tools, "Optional notebook", "older clients preserve omitted resource fields");
    assert.equal((await edit({ expectedVersion: 3, essentials: "x".repeat(3001) })).status, 400);
    assert.equal((await edit({ expectedVersion: 1, essentials: "Stale edit" })).status, 409);
  } finally { raw.close(); }
});

test("reviewed resource fields cannot change directly in SQLite", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE academy_courses (status TEXT); INSERT INTO academy_courses VALUES ('draft')");
    db.exec(await readFile(path.join(migrationRoot, "0027_course_resources.sql"), "utf8"));
    db.exec("UPDATE academy_courses SET essentials='Workbook', recommended_tools='Notebook'");
    for (const status of ["pending_review", "approved", "published", "archived"]) {
      db.prepare("UPDATE academy_courses SET status=?").run(status);
      assert.throws(() => db.exec("UPDATE academy_courses SET essentials='Replaced'"), /frozen outside draft/);
      assert.throws(() => db.exec("UPDATE academy_courses SET recommended_tools='Replaced'"), /frozen outside draft/);
    }
  } finally { db.close(); }
});
