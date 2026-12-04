import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

function database() {
  const db = new DatabaseSync(":memory:");
  for (const name of readdirSync(new URL("../drizzle/", import.meta.url))
    .filter((n) => /^\d{4}_.+\.sql$/.test(n))
    .sort()) {
    db.exec(readFileSync(new URL(`../drizzle/${name}`, import.meta.url), "utf8"));
  }
  db.exec(
    "INSERT INTO organizations(id,slug,name,kind) VALUES('org','academy','Academy','platform')",
  );
  db.exec(
    "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title) VALUES('course','org','firearms-101','instructor','course','Course')",
  );
  return db;
}

test("D1 Academy migration applies after all existing migrations without content seeds", () => {
  const db = database();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM course_channels").get().n, 5);
  for (const table of [
    "lessons",
    "quizzes",
    "enrolments",
    "certificates",
    "course_reviews",
    "course_leads",
  ])
    assert.equal(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n, 0);
  db.close();
});

test("intro rejects duration over two minutes, non-video and paid access", () => {
  const db = database();
  const insert = db.prepare(
    "INSERT INTO lessons(id,course_id,title,kind,is_intro,is_free,sequence,duration_seconds) VALUES(?,'course','Intro',?,1,?,0,?)",
  );
  assert.throws(() => insert.run("long", "video", 1, 121), /CHECK/);
  assert.throws(() => insert.run("paid", "video", 0, 120), /CHECK/);
  assert.throws(() => insert.run("file", "document", 1, 120), /CHECK/);
  insert.run("intro", "video", 1, 120);
  assert.throws(() => insert.run("second", "video", 1, 120), /UNIQUE/);
  db.close();
});

test("completion guards certificates and reviews; paid enrolment needs a session", () => {
  const db = database();
  assert.throws(
    () =>
      db.exec(
        "INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('paid','course','buyer','stripe')",
      ),
    /CHECK/,
  );
  db.exec(
    "INSERT INTO enrolments(id,course_id,account_user_id,source) VALUES('enrol','course','learner','free')",
  );
  assert.throws(
    () => db.exec("INSERT INTO certificates(id,enrolment_id) VALUES('cert','enrol')"),
    /completion/,
  );
  assert.throws(
    () =>
      db.exec(
        "INSERT INTO course_reviews(id,enrolment_id,rating,body) VALUES('review','enrol',5,'')",
      ),
    /completion/,
  );
  db.exec(
    "UPDATE enrolments SET status='completed',completed_at=CURRENT_TIMESTAMP WHERE id='enrol'",
  );
  db.exec("INSERT INTO certificates(id,enrolment_id) VALUES('cert','enrol')");
  db.exec("INSERT INTO course_reviews(id,enrolment_id,rating,body) VALUES('review','enrol',5,'')");
  db.close();
});
