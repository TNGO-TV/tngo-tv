import { assertNightMigrationOrder } from "./helpers/migration-order.mjs";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const migrationRoot = path.join(projectRoot, "drizzle");
const academyTables = [
  "academy_instructor_profiles",
  "academy_courses",
  "academy_modules",
  "academy_lessons",
  "academy_entitlements",
  "academy_enrollments",
  "academy_lesson_progress",
  "academy_marketing_opportunities",
];

async function migrationFiles() {
  return (await readdir(migrationRoot)).filter((name) => /^\d{4}_.+\.sql$/.test(name)).sort();
}

async function applyMigration(db, name) {
  const source = await readFile(path.join(migrationRoot, name), "utf8");
  const statements = source
    .split("--> statement-breakpoint")
    .map((statement) => statement.trim())
    .filter(Boolean);
  for (const [index, statement] of statements.entries()) {
    try {
      db.exec(statement);
    } catch (error) {
      throw new Error(`${name} statement ${index + 1} failed: ${error.message}`, {
        cause: error,
      });
    }
  }
}

async function openMigratedDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  const files = await migrationFiles();
  assertNightMigrationOrder(files);
  assert.ok(files.includes("0022_academy_learning_foundation.sql"));
  assert.ok(files.includes("0025_tngo_originals_broadcast_audit.sql"));
  for (const name of files) await applyMigration(db, name);
  return db;
}

function expectDatabaseRejection(action, pattern) {
  assert.throws(action, (error) => {
    assert.match(String(error?.message ?? error), pattern);
    return true;
  });
}

function seedCourseShell(db, { assignInstructor = true } = {}) {
  const owner = "owner@tngo.test";
  const instructorChannelSql = assignInstructor ? "'channel_instructor_test'" : "NULL";
  db.exec(`
    INSERT INTO organizations (id, slug, name, kind)
    VALUES ('org_academy_test', 'academy-test', 'Academy Test', 'platform');
    INSERT INTO organization_memberships (id, organization_id, user_email, role, status)
    VALUES ('membership_academy_owner', 'org_academy_test', '${owner}', 'owner', 'active');
    INSERT INTO channels
      (id, organization_id, slug, name, channel_type, verification_status, publishing_status)
    VALUES
      ('channel_academy_test', 'org_academy_test', 'firearms-101', 'Firearms 101', 'platform', 'verified', 'active'),
      ('channel_instructor_test', 'org_academy_test', 'instructor-test', 'Test Instructor',
       'instructor', 'verified', 'active');
    INSERT INTO channel_studio_workspaces
      (channel_id, organization_id, status, template_key, template_version,
       terms_version, created_by, updated_by)
    VALUES
      ('channel_instructor_test', 'org_academy_test', 'active', 'standard_channel_v1', 1,
       'channel_media_terms_v1', '${owner}', '${owner}');
    INSERT INTO academy_instructor_profiles
      (channel_id, organization_id, display_name, created_by, updated_by)
    VALUES
      ('channel_instructor_test', 'org_academy_test', 'Test Instructor', '${owner}', '${owner}');
    UPDATE academy_instructor_profiles
    SET verification_status = 'verified', verification_evidence_json = '{}',
        verification_evidence_sha256 = '${"9".repeat(64)}', verified_by = '${owner}',
        verified_at = CURRENT_TIMESTAMP, status = 'active', updated_by = '${owner}', version = 2
    WHERE channel_id = 'channel_instructor_test';
    INSERT INTO programmes
      (id, organization_id, channel_id, slug, title, classification, rights_confirmed, created_by)
    VALUES
      ('course_shell', 'org_academy_test', 'channel_academy_test', 'safe-handling',
       'Safe Handling', 'education', 1, '${owner}');
    INSERT INTO academy_courses
      (programme_id, organization_id, academy_channel_id, instructor_channel_id, create_idempotency_key,
       create_request_sha256, created_by, updated_by)
    VALUES
      ('course_shell', 'org_academy_test', 'channel_academy_test', ${instructorChannelSql}, 'course-create-1',
       '${"a".repeat(64)}', '${owner}', '${owner}');
    INSERT INTO academy_modules
      (id, organization_id, course_id, slug, title, sort_order,
       create_idempotency_key, create_request_sha256, created_by, updated_by)
    VALUES
      ('module_shell', 'org_academy_test', 'course_shell', 'fundamentals', 'Fundamentals', 0,
       'module-create-1', '${"b".repeat(64)}', '${owner}', '${owner}');
    INSERT INTO episodes
      (id, organization_id, programme_id, slug, title, status, created_by)
    VALUES
      ('lesson_shell', 'org_academy_test', 'course_shell', 'first-lesson', 'First lesson',
       'draft', '${owner}');
    INSERT INTO academy_lessons
      (episode_id, organization_id, course_id, module_id, lesson_type, status, sort_order,
       create_idempotency_key, create_request_sha256, created_by, updated_by)
    VALUES
      ('lesson_shell', 'org_academy_test', 'course_shell', 'module_shell', 'article', 'draft', 0,
       'lesson-create-1', '${"c".repeat(64)}', '${owner}', '${owner}');
  `);
  return owner;
}

function prepareCourseForPublishGuard(db, owner, { paid = false } = {}) {
  let courseVersion = 1;
  if (paid) {
    courseVersion += 1;
    db.prepare(
      `
      UPDATE academy_courses
      SET access_model = 'paid', price_minor = 1000, updated_by = ?, version = ?
      WHERE programme_id = 'course_shell'
    `,
    ).run(owner, courseVersion);
  }

  db.prepare(
    `
    UPDATE academy_lessons
    SET article_body = 'Ready for release', status = 'ready', updated_by = ?, version = 2
    WHERE episode_id = 'lesson_shell'
  `,
  ).run(owner);
  courseVersion += 1;
  db.prepare(
    `
    UPDATE academy_courses
    SET status = 'pending_review', review_snapshot_json = '{}',
        review_snapshot_sha256 = ?, submitted_by = ?, submitted_at = CURRENT_TIMESTAMP,
        updated_by = ?, version = ?
    WHERE programme_id = 'course_shell'
  `,
  ).run("a".repeat(64), owner, owner, courseVersion);
  courseVersion += 1;
  db.prepare(
    `
    UPDATE academy_courses
    SET status = 'approved', review_evidence_json = '{}', review_evidence_sha256 = ?,
        reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, updated_by = ?, version = ?
    WHERE programme_id = 'course_shell'
  `,
  ).run("b".repeat(64), owner, owner, courseVersion);

  db.prepare(
    `
    INSERT INTO content_revisions
      (id, organization_id, subject_type, subject_id, revision_number,
       snapshot_json, snapshot_sha256, status, created_by, submitted_at)
    VALUES
      ('publish_guard_revision', 'org_academy_test', 'episode', 'lesson_shell', 1,
       '{}', ?, 'approved', ?, CURRENT_TIMESTAMP)
  `,
  ).run("c".repeat(64), owner);
  db.exec(`
    UPDATE episodes
    SET status = 'published', published_revision_id = 'publish_guard_revision', version = 2
    WHERE id = 'lesson_shell';
  `);
  db.prepare(
    `
    UPDATE academy_lessons SET status = 'published', updated_by = ?, version = 3
    WHERE episode_id = 'lesson_shell'
  `,
  ).run(owner);
  db.prepare(
    `
    UPDATE academy_modules SET status = 'published', updated_by = ?, version = 2
    WHERE id = 'module_shell'
  `,
  ).run(owner);

  return courseVersion;
}

test("Version 48 applies and replays idempotently without seeding Academy actors or content", async () => {
  const db = await openMigratedDatabase();
  try {
    const tables = new Set(
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all()
        .map((row) => row.name),
    );
    for (const table of academyTables) {
      assert.ok(tables.has(table), `missing ${table}`);
      assert.equal(db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count, 0);
      assert.ok(
        db
          .prepare(
            "SELECT count(*) AS count FROM sqlite_master WHERE type = 'trigger' AND tbl_name = ?",
          )
          .get(table).count > 0,
        `${table} must have database guards`,
      );
    }

    const before = db
      .prepare("SELECT count(*) AS count FROM sqlite_master WHERE name LIKE 'academy_%'")
      .get().count;
    await applyMigration(db, "0022_academy_learning_foundation.sql");
    const after = db
      .prepare("SELECT count(*) AS count FROM sqlite_master WHERE name LIKE 'academy_%'")
      .get().count;
    assert.equal(after, before);
  } finally {
    db.close();
  }
});

test("Version 48 supports draft shells, review reset, and the owner-approved publish order", async () => {
  const db = await openMigratedDatabase();
  const owner = seedCourseShell(db);
  const snapshotHash = "d".repeat(64);
  const reviewHash = "e".repeat(64);
  const publishHash = "f".repeat(64);
  try {
    for (const unsupportedType of ["mixed", "quiz", "live"]) {
      expectDatabaseRejection(
        () =>
          db
            .prepare(
              `
          UPDATE academy_lessons
          SET lesson_type = ?, version = 2, updated_by = ?
          WHERE episode_id = 'lesson_shell'
        `,
            )
            .run(unsupportedType, owner),
        /CHECK constraint failed: academy_lessons_type_check/,
      );
    }
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        UPDATE academy_lessons
        SET status = 'ready', version = 2, updated_by = ?
        WHERE episode_id = 'lesson_shell'
      `,
          )
          .run(owner),
      /CHECK constraint failed: academy_lessons_payload_check/,
    );
    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        UPDATE academy_courses
        SET status = 'pending_review', review_snapshot_json = '{}',
            review_snapshot_sha256 = ?, submitted_by = ?, submitted_at = CURRENT_TIMESTAMP,
            updated_by = ?, version = 2
        WHERE programme_id = 'course_shell'
      `,
          )
          .run(snapshotHash, owner, owner),
      /complete ready lesson structure/,
    );

    db.prepare(
      `
      UPDATE academy_lessons
      SET article_body = 'Reviewed lesson copy', status = 'ready', version = 2, updated_by = ?
      WHERE episode_id = 'lesson_shell'
    `,
    ).run(owner);
    db.prepare(
      `
      UPDATE academy_courses
      SET status = 'pending_review', review_snapshot_json = '{}',
          review_snapshot_sha256 = ?, submitted_by = ?, submitted_at = CURRENT_TIMESTAMP,
          updated_by = ?, version = 2
      WHERE programme_id = 'course_shell'
    `,
    ).run(snapshotHash, owner, owner);
    db.prepare(
      `
      UPDATE academy_courses
      SET status = 'draft', review_snapshot_json = NULL, review_snapshot_sha256 = NULL,
          review_evidence_json = NULL, review_evidence_sha256 = NULL,
          submitted_by = NULL, submitted_at = NULL, reviewed_by = NULL, reviewed_at = NULL,
          publish_evidence_sha256 = NULL, published_by = NULL, published_at = NULL,
          updated_by = ?, version = 3
      WHERE programme_id = 'course_shell'
    `,
    ).run(owner);
    assert.equal(
      db.prepare("SELECT status FROM academy_courses WHERE programme_id = 'course_shell'").get()
        .status,
      "draft",
    );

    db.prepare(
      `
      UPDATE academy_courses
      SET status = 'pending_review', review_snapshot_json = '{}',
          review_snapshot_sha256 = ?, submitted_by = ?, submitted_at = CURRENT_TIMESTAMP,
          updated_by = ?, version = 4
      WHERE programme_id = 'course_shell'
    `,
    ).run(snapshotHash, owner, owner);
    db.prepare(
      `
      UPDATE academy_courses
      SET status = 'approved', review_evidence_json = '{}', review_evidence_sha256 = ?,
          reviewed_by = ?, reviewed_at = CURRENT_TIMESTAMP, updated_by = ?, version = 5
      WHERE programme_id = 'course_shell'
    `,
    ).run(reviewHash, owner, owner);

    expectDatabaseRejection(
      () =>
        db
          .prepare(
            `
        UPDATE academy_lessons SET status = 'published', updated_by = ?, version = 3
        WHERE episode_id = 'lesson_shell'
      `,
          )
          .run(owner),
      /published episode revision/,
    );
    db.prepare(
      `
      INSERT INTO content_revisions
        (id, organization_id, subject_type, subject_id, revision_number,
         snapshot_json, snapshot_sha256, status, created_by, submitted_at)
      VALUES
        ('lesson_revision_1', 'org_academy_test', 'episode', 'lesson_shell', 1,
         '{}', ?, 'approved', ?, CURRENT_TIMESTAMP)
    `,
    ).run("1".repeat(64), owner);
    db.exec(`
      UPDATE episodes
      SET status = 'published', published_revision_id = 'lesson_revision_1', version = 2
      WHERE id = 'lesson_shell';
    `);
    db.prepare(
      `
      UPDATE academy_lessons SET status = 'published', updated_by = ?, version = 3
      WHERE episode_id = 'lesson_shell'
    `,
    ).run(owner);
    db.prepare(
      `
      UPDATE academy_modules SET status = 'published', updated_by = ?, version = 2
      WHERE id = 'module_shell'
    `,
    ).run(owner);
    db.prepare(
      `
      UPDATE academy_courses
      SET status = 'published', publish_evidence_sha256 = ?, published_by = ?,
          published_at = CURRENT_TIMESTAMP, updated_by = ?, version = 6
      WHERE programme_id = 'course_shell'
    `,
    ).run(publishHash, owner, owner);

    assert.deepEqual(
      {
        ...db
          .prepare(
            `
        SELECT c.status AS course, m.status AS module, l.status AS lesson
        FROM academy_courses c
        JOIN academy_modules m ON m.course_id = c.programme_id
        JOIN academy_lessons l ON l.module_id = m.id
        WHERE c.programme_id = 'course_shell'
      `,
          )
          .get(),
      },
      { course: "published", module: "published", lesson: "published" },
    );
  } finally {
    db.close();
  }
});

test("Version 48 guards learner identity, monotonic progress, and owner marketing control", async () => {
  const db = await openMigratedDatabase();
  const owner = seedCourseShell(db);
  try {
    db.exec(`
      UPDATE academy_lessons
      SET article_body = 'Ready', status = 'ready', updated_by = '${owner}', version = 2;
      UPDATE academy_courses
      SET status = 'pending_review', review_snapshot_json = '{}',
          review_snapshot_sha256 = '${"2".repeat(64)}', submitted_by = '${owner}',
          submitted_at = CURRENT_TIMESTAMP, updated_by = '${owner}', version = 2;
      UPDATE academy_courses
      SET status = 'approved', review_evidence_json = '{}',
          review_evidence_sha256 = '${"3".repeat(64)}', reviewed_by = '${owner}',
          reviewed_at = CURRENT_TIMESTAMP, updated_by = '${owner}', version = 3;
      INSERT INTO content_revisions
        (id, organization_id, subject_type, subject_id, revision_number,
         snapshot_json, snapshot_sha256, status, created_by)
      VALUES ('progress_revision', 'org_academy_test', 'episode', 'lesson_shell', 1,
              '{}', '${"4".repeat(64)}', 'approved', '${owner}');
      UPDATE episodes
      SET status = 'published', published_revision_id = 'progress_revision', version = 2;
      UPDATE academy_lessons
      SET status = 'published', updated_by = '${owner}', version = 3;
      UPDATE academy_modules
      SET status = 'published', updated_by = '${owner}', version = 2;
      UPDATE academy_courses
      SET status = 'published', publish_evidence_sha256 = '${"5".repeat(64)}',
          published_by = '${owner}', published_at = CURRENT_TIMESTAMP,
          updated_by = '${owner}', version = 4;
      INSERT INTO academy_enrollments
        (id, organization_id, course_id, account_user_id, user_email, created_by, updated_by)
      VALUES ('enrollment_1', 'org_academy_test', 'course_shell', 'account_1',
              'learner@example.test', 'learner@example.test', 'learner@example.test');
      INSERT INTO academy_lesson_progress
        (id, organization_id, enrollment_id, lesson_episode_id, progress_percent,
         last_event_id, last_event_sha256, occurred_at, started_at)
      VALUES ('progress_1', 'org_academy_test', 'enrollment_1', 'lesson_shell', 40,
              'event_1', '${"6".repeat(64)}', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
      INSERT INTO academy_marketing_opportunities
        (id, organization_id, scope_type, scope_ref, academy_channel_id, course_id,
         placement_key, opportunity_type, title, create_idempotency_key,
         create_request_sha256, created_by, updated_by)
      VALUES ('opportunity_1', 'org_academy_test', 'course', 'course_shell',
              'channel_academy_test', 'course_shell', 'course_sidebar', 'sponsorship',
              'Course sponsor', 'marketing-create-1', '${"7".repeat(64)}', '${owner}', '${owner}');
    `);

    expectDatabaseRejection(
      () =>
        db.exec(`
        UPDATE academy_lesson_progress
        SET progress_percent = 20, last_event_id = 'event_2',
            last_event_sha256 = '${"8".repeat(64)}', occurred_at = CURRENT_TIMESTAMP,
            version = 2 WHERE id = 'progress_1';
      `),
      /monotonic lifecycle mutation/,
    );
    expectDatabaseRejection(
      () =>
        db.exec(`
        UPDATE academy_marketing_opportunities
        SET status = 'open', updated_by = 'outsider@example.test', version = 2
        WHERE id = 'opportunity_1';
      `),
      /invalid academy marketing owner/,
    );
  } finally {
    db.close();
  }
});

test("Version 48 database publication guard rejects paid access and a missing instructor", async () => {
  for (const scenario of [
    { paid: true, removeInstructor: false },
    { paid: false, removeInstructor: true },
  ]) {
    const db = await openMigratedDatabase();
    const owner = seedCourseShell(db, { assignInstructor: !scenario.removeInstructor });
    try {
      const version = prepareCourseForPublishGuard(db, owner, scenario);
      expectDatabaseRejection(
        () =>
          db
            .prepare(
              `
          UPDATE academy_courses
          SET status = 'published', publish_evidence_sha256 = ?, published_by = ?,
              published_at = CURRENT_TIMESTAMP, updated_by = ?, version = ?
          WHERE programme_id = 'course_shell'
        `,
            )
            .run("d".repeat(64), owner, owner, version + 1),
        /academy publication requires exact owner evidence/,
      );
      assert.equal(
        db.prepare("SELECT status FROM academy_courses WHERE programme_id='course_shell'").get()
          .status,
        "approved",
      );
    } finally {
      db.close();
    }
  }
});
