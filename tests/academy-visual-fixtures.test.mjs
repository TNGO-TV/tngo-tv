import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";

test("concrete Academy checker paths resolve to the published records, preview and learner certificate", async (t) => {
  const { raw } = await d1Fixture(t);
  const { pages } = JSON.parse(await readFile("tests/fixtures/pages/routes.json", "utf8"));
  const page = (name) => pages["/academy/" + name];
  const path = (name) => page(name).checkPath.split("/");
  raw
    .prepare(
      "INSERT OR IGNORE INTO organizations(id,slug,name,kind) VALUES('org_tngo','tngo','TNGO','platform')",
    )
    .run();
  raw.exec(await readFile(page("courses/[slug]").fixture, "utf8"));
  const instructor = pages["/instructors/[slug]"];
  raw.exec(await readFile(instructor.fixture, "utf8"));
  const publicProfile = raw
    .prepare(
      "SELECT p.status, p.verification_status FROM academy_instructor_profiles p JOIN channels c ON c.id=p.channel_id WHERE c.slug=?",
    )
    .get(instructor.checkPath.split("/").at(-1));
  assert.equal(publicProfile.status, "active");
  assert.equal(publicProfile.verification_status, "verified");
  const published = raw.prepare("SELECT * FROM courses WHERE slug=? AND status='published'");
  const course = published.get(path("courses/[slug]").at(-1));
  assert.ok(course);
  assert.equal(path("courses/[slug]/preview/[lessonId]")[3], course.slug);
  assert.ok(
    raw
      .prepare(
        "SELECT 1 FROM lessons WHERE course_id=? AND id=? AND is_free=1 AND status='published'",
      )
      .get(course.id, path("courses/[slug]/preview/[lessonId]").at(-1)),
  );
  const assessment = raw
    .prepare(
      "SELECT COUNT(*) AS choices, SUM(a.is_correct) AS correct FROM quizzes z JOIN quiz_questions q ON q.quiz_id=z.id JOIN quiz_answers a ON a.question_id=q.id WHERE z.lesson_id=?",
    )
    .get(path("courses/[slug]/preview/[lessonId]").at(-1));
  assert.equal(assessment.choices, 2);
  assert.equal(assessment.correct, 1);
  assert.equal(path("purchase/[courseId]").at(-1), course.id);
  assert.ok(course.price_minor > 0);
  assert.equal(page("upcoming/[slug]").fixture, undefined);
  const cert = page("certificates/[certificateId]");
  assert.equal(
    raw
      .prepare(
        "SELECT account_user_id FROM enrolments JOIN certificates ON certificates.enrolment_id=enrolments.id WHERE certificates.id=? AND enrolments.status='completed'",
      )
      .get(cert.checkPath.split("/").at(-1)).account_user_id,
    "clerk:user_" + cert.identity.id.replaceAll("_", ""),
  );
  assert.equal(path("teach/onboarding/[step]").at(-1), "profile");
});
