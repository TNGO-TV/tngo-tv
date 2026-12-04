import assert from "node:assert/strict";
import test from "node:test";
import { d1Fixture } from "./support/academy-d1-fixture.mjs";
test("free enrolment, stable-account access, monotonic progress and certificate", async (t) => {
  const { raw, core, learning } = await d1Fixture(t);
  const enrolled = await learning.enrolD1Free("course", "learner");
  assert.equal(
    (await learning.enrolD1Free("course", "learner")).enrollmentId,
    enrolled.enrollmentId,
  );
  assert.equal(await core.d1CourseAccess("course", "intruder"), null);
  await assert.rejects(() => learning.saveD1Progress("course", "lesson", "intruder"), /access/);
  await learning.saveD1Progress("course", "lesson", "learner", 60);
  assert.equal((await core.d1LearnerCourse("course", "learner")).enrollment.progressPercent, 60);
  await learning.saveD1Progress("course", "lesson", "learner", 100);
  await learning.saveD1Progress("course", "lesson", "learner", 20);
  assert.equal((await core.d1LearnerCourse("course", "learner")).enrollment.progressPercent, 100);
  assert.equal(raw.prepare("SELECT COUNT(*) n FROM certificates").get().n, 1);
  raw.exec("UPDATE courses SET status='draft'");
  assert.equal(await core.d1CourseAccess("course", "learner"), null);
  assert.deepEqual(await core.listD1PublishedCourses(), []);
});
test("private notes, quiz grading and attempt limits stay in D1", async (t) => {
  const { raw, core, learning } = await d1Fixture(t);
  await learning.enrolD1Free("course", "learner");
  raw.exec(
    "INSERT INTO lessons(id,course_id,title,kind,sequence,status) VALUES('quizlesson','course','Quiz','quiz',2,'published'); INSERT INTO quizzes(id,lesson_id,pass_mark,max_attempts) VALUES('quiz','quizlesson',70,2); INSERT INTO quiz_questions(id,quiz_id,prompt,kind,sequence) VALUES('q','quiz','Question','single',0); INSERT INTO quiz_answers(id,question_id,label,is_correct,sequence) VALUES('q:a:1','q','A',1,0),('q:a:2','q','B',0,1)",
  );
  const publicQuiz = await learning.d1Quiz("quizlesson");
  assert.equal(publicQuiz.questions[0].correct, undefined);
  await assert.rejects(() => learning.saveD1Progress("course", "quizlesson", "learner"), /Pass/);
  const input = (id) => ({
    revision: publicQuiz.revision,
    answers: [{ questionId: 1, answerIds: [id] }],
  });
  const failed = await learning.submitD1Quiz("course", "quizlesson", "learner", input(2));
  assert.equal(failed.passed, false);
  const passed = await learning.submitD1Quiz("course", "quizlesson", "learner", input(1));
  assert.equal(passed.passed, true);
  await assert.rejects(
    () => learning.submitD1Quiz("course", "quizlesson", "learner", input(1)),
    /attempts/,
  );
  const note = { id: "note", kind: "note", timestampMs: 0, body: "Private", version: 0 };
  await learning.saveD1Annotation("learner", "lesson", note);
  assert.deepEqual(await learning.d1Annotations("intruder", "lesson"), []);
  await assert.rejects(() => learning.saveD1Annotation("intruder", "lesson", note), /changed/);
  assert.equal((await core.d1LearnerCourse("course", "learner")).enrollment.progressPercent, 50);
});
test("Studio scopes courses and enforces intro and quiz policy", async (t) => {
  const f = await d1Fixture(t);
  const { loadD1Module } = await import("./support/academy-d1-fixture.mjs");
  class AcademyStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    ...f.learning,
    ...domain,
    AcademyStudioInputError,
  });
  const owner = {
    accountUserId: "owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
    actor: "owner@tngo.test",
  };
  const stranger = {
    ...owner,
    isOwner: false,
    accountUserId: "stranger",
    channels: [{ channelType: "instructor", role: "brand_editor" }],
  };
  const at = async (id) => (await studio.studioCourse(owner, id)).version;
  await assert.rejects(() => studio.studioCourse(stranger, "course"), /access/);
  const created = await studio.createStudioCourse(owner, {
    name: "Course title",
    channel: "gunsmith",
  });
  assert.equal(created.channel.is_published, false);
  await assert.rejects(
    async () =>
      studio.mutateStudioCourse(owner, created.channel.id, {
        version: await at(created.channel.id),
        action: "publish",
      }),
    /intro/,
  );
  const c = await studio.mutateStudioCourse(owner, created.channel.id, {
    version: await at(created.channel.id),
    action: "add",
    name: "Intro",
    category: "video",
  });
  const l = c.lessons[0];
  f.raw
    .prepare("UPDATE lessons SET duration_seconds=121,mux_playback_id=? WHERE id=?")
    .run("signed", l.id);
  await assert.rejects(
    async () =>
      studio.mutateStudioCourse(owner, c.channel.id, {
        version: await at(c.channel.id),
        action: "intro",
        lessonId: l.id,
      }),
    /two minutes/,
  );
  f.raw.prepare("UPDATE lessons SET duration_seconds=120 WHERE id=?").run(l.id);
  await studio.mutateStudioCourse(owner, c.channel.id, {
    version: await at(c.channel.id),
    action: "intro",
    lessonId: l.id,
  });
  await assert.rejects(
    async () =>
      studio.mutateStudioCourse(
        {
          ...owner,
          isOwner: false,
          channels: [{ channelType: "instructor", role: "brand_editor" }],
        },
        c.channel.id,
        { version: await at(c.channel.id), action: "publish" },
      ),
    /access/,
  );
  await studio.mutateStudioCourse(owner, c.channel.id, {
    version: await at(c.channel.id),
    action: "publish",
  });
  assert.equal(
    (await f.core.getD1PublishedCourse(c.channel.id, "id")).modules[0].lessons[0].isIntro,
    true,
  );
});
test("free-lesson flags preserve public intro and require sign-in only for other previews", async (t) => {
  const f = await d1Fixture(t);
  f.raw.exec(
    "INSERT INTO lessons(id,course_id,title,kind,is_intro,is_free,sequence,duration_seconds,status) VALUES('intro','course','Intro','video',1,1,0,120,'published'); UPDATE courses SET first_lesson_free=1,free_requires_signin=1",
  );
  const detail = await f.core.getD1PublishedCourse("course", "id"),
    lessons = detail.modules.flatMap((m) => m.lessons);
  assert.equal(lessons.find((l) => l.id === "intro").previewAvailable, true);
  assert.equal(lessons.find((l) => l.id === "intro").requiresSignIn, false);
  assert.equal(lessons.find((l) => l.id === "lesson").previewAvailable, true);
  assert.equal(lessons.find((l) => l.id === "lesson").requiresSignIn, true);
  f.raw.exec("UPDATE courses SET first_lesson_free=0");
  assert.equal(
    (await f.core.getD1PublishedCourse("course", "id")).modules
      .flatMap((m) => m.lessons)
      .find((l) => l.id === "lesson").previewAvailable,
    false,
  );
  f.raw.exec("UPDATE lessons SET is_free=1 WHERE id='lesson'");
  assert.equal(
    (await f.core.getD1PublishedCourse("course", "id")).modules
      .flatMap((m) => m.lessons)
      .find((l) => l.id === "lesson").previewAvailable,
    true,
  );
});

// Course pricing lives in the D1 Course Studio (the legacy /api/academy-studio/courses/** routes were removed).
test("Course Studio pricing saves exact cents, rejects invalid prices and stays course-scoped", async (t) => {
  const f = await d1Fixture(t);
  const { loadD1Module } = await import("./support/academy-d1-fixture.mjs");
  class AcademyStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    ...f.learning,
    ...domain,
    AcademyStudioInputError,
  });
  const owner = {
    accountUserId: "owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
    actor: "owner@tngo.test",
  };
  const stranger = {
    ...owner,
    isOwner: false,
    accountUserId: "stranger",
    channels: [{ channelType: "instructor", role: "brand_editor" }],
  };
  const at = async (id) => (await studio.studioCourse(owner, id)).version;
  const created = await studio.createStudioCourse(owner, {
    name: "Priced course",
    channel: "gunsmith",
  });
  const id = created.channel.id;
  await studio.mutateStudioCourse(owner, id, {
    version: await at(id),
    action: "pricing",
    price: 19.99,
  });
  assert.equal(
    f.raw.prepare("SELECT price_minor,currency FROM courses WHERE id=?").get(id).price_minor,
    1999,
  );
  for (const price of [-1, 1000001, Number.NaN, "19.99"])
    await assert.rejects(async () =>
      studio.mutateStudioCourse(owner, id, { version: await at(id), action: "pricing", price }),
    );
  assert.equal(
    f.raw.prepare("SELECT price_minor FROM courses WHERE id=?").get(id).price_minor,
    1999,
  );
  await assert.rejects(
    async () =>
      studio.mutateStudioCourse(stranger, id, {
        version: await at(id),
        action: "pricing",
        price: 1,
      }),
    /access/,
  );
  assert.equal(
    f.raw.prepare("SELECT price_minor FROM courses WHERE id=?").get(id).price_minor,
    1999,
  );
});

test("Course Studio changes are compare-and-set and replayed adds are idempotent", async (t) => {
  const f = await d1Fixture(t);
  const { loadD1Module } = await import("./support/academy-d1-fixture.mjs");
  class AcademyStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    ...f.learning,
    ...domain,
    AcademyStudioInputError,
  });
  const owner = {
    accountUserId: "owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
    actor: "owner@tngo.test",
  };
  const requestId = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const created = await studio.createStudioCourse(owner, {
    name: "Course title",
    channel: "gunsmith",
    requestId,
  });
  assert.equal(
    (
      await studio.createStudioCourse(owner, {
        name: "Course title",
        channel: "gunsmith",
        requestId,
      })
    ).channel.id,
    created.channel.id,
  );
  assert.equal(
    f.raw.prepare("SELECT COUNT(*) n FROM courses WHERE title='Course title'").get().n,
    1,
  );
  const id = created.channel.id,
    read = created.version;
  const add = {
    action: "add",
    name: "Slides",
    category: "slides",
    requestId: "1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
    version: read,
  };
  const once = await studio.mutateStudioCourse(owner, id, add);
  assert.equal(once.version, read + 1);
  // The same request again (e.g. a retried network call) returns the course without a second lesson.
  const again = await studio.mutateStudioCourse(owner, id, add);
  assert.equal(again.lessons.length, 1);
  assert.equal(again.version, read + 1);
  // A change made from a stale read is refused and writes nothing.
  await assert.rejects(
    () => studio.mutateStudioCourse(owner, id, { action: "pricing", price: 5, version: read }),
    (error) => error.status === 409,
  );
  assert.equal(f.raw.prepare("SELECT price_minor FROM courses WHERE id=?").get(id).price_minor, 0);
  await studio.mutateStudioCourse(owner, id, { action: "pricing", price: 5, version: read + 1 });
  assert.equal(
    f.raw.prepare("SELECT price_minor,version FROM courses WHERE id=?").get(id).price_minor,
    500,
  );
});

test("Course Studio renames a section of its own course only", async (t) => {
  const f = await d1Fixture(t);
  const { loadD1Module } = await import("./support/academy-d1-fixture.mjs");
  class AcademyStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    ...f.learning,
    ...domain,
    AcademyStudioInputError,
  });
  const owner = {
    accountUserId: "owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
    actor: "owner@tngo.test",
  };
  const make = (name) => studio.createStudioCourse(owner, { name, channel: "gunsmith" });
  const first = await make("First course");
  const other = await make("Other course");
  const withSection = await studio.mutateStudioCourse(owner, first.channel.id, {
    action: "section",
    name: "Getting started",
    version: first.version,
  });
  const [section] = withSection.sections;
  const renamed = await studio.mutateStudioCourse(owner, first.channel.id, {
    action: "rename-section",
    sectionId: section.id,
    name: "  Zeroing  ",
    version: withSection.version,
  });
  assert.equal(renamed.sections[0].title, "Zeroing");
  assert.equal(renamed.version, withSection.version + 1);
  // A section of another course, a missing name and a stale read are all refused.
  for (const [course, input, status] of [
    [other, { sectionId: section.id, name: "Moved" }, 400],
    [renamed, { sectionId: section.id, name: " " }, 400],
    [withSection, { sectionId: section.id, name: "Stale" }, 409],
  ])
    await assert.rejects(
      () =>
        studio.mutateStudioCourse(owner, course.channel.id, {
          action: "rename-section",
          version: course.version,
          ...input,
        }),
      (error) => error.status === status,
    );
  assert.equal(
    f.raw.prepare("SELECT title FROM course_sections WHERE id=?").get(section.id).title,
    "Zeroing",
  );
});

test("Course Studio sets a quiz lesson's attempts, one to 100, on quizzes only", async (t) => {
  const f = await d1Fixture(t);
  const { loadD1Module } = await import("./support/academy-d1-fixture.mjs");
  class AcademyStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    ...f.learning,
    ...domain,
    AcademyStudioInputError,
  });
  const owner = {
    accountUserId: "owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
    actor: "owner@tngo.test",
  };
  let course = await studio.createStudioCourse(owner, { name: "Quiz course", channel: "gunsmith" });
  const id = course.channel.id;
  course = await studio.mutateStudioCourse(owner, id, {
    action: "add",
    name: "Wind check",
    category: "quiz",
    version: course.version,
  });
  course = await studio.mutateStudioCourse(owner, id, {
    action: "add",
    name: "Notes",
    category: "document",
    version: course.version,
  });
  const quiz = course.lessons.find((lesson) => lesson.name === "Wind check");
  const notes = course.lessons.find((lesson) => lesson.name === "Notes");
  course = await studio.mutateStudioCourse(owner, id, {
    action: "attempts",
    lessonId: quiz.id,
    attempts: 5,
    version: course.version,
  });
  assert.equal(
    f.raw.prepare("SELECT max_attempts FROM quizzes WHERE lesson_id=?").get(quiz.id).max_attempts,
    5,
  );
  assert.equal(course.quizzes.find((item) => item.lessonId === quiz.id).policy.maxAttempts, 5);
  for (const input of [
    { lessonId: quiz.id, attempts: 0 },
    { lessonId: quiz.id, attempts: 101 },
    { lessonId: quiz.id, attempts: 2.5 },
    { lessonId: quiz.id, attempts: "3" },
    { lessonId: notes.id, attempts: 3 },
  ])
    await assert.rejects(
      () =>
        studio.mutateStudioCourse(owner, id, {
          action: "attempts",
          version: course.version,
          ...input,
        }),
      (error) => error.status === 400,
    );
});

test("Course Studio students carry member names and completed lessons, never account ids", async (t) => {
  const f = await d1Fixture(t);
  const { loadD1Module } = await import("./support/academy-d1-fixture.mjs");
  class AcademyStudioInputError extends Error {
    constructor(code, message, status = 400) {
      super(message);
      this.code = code;
      this.status = status;
    }
  }
  const domain = await loadD1Module("lib/domain/academy-assessment.ts");
  const studio = await loadD1Module("lib/server/academy-d1-studio.ts", {
    ...f.deps,
    ...f.learning,
    ...domain,
    AcademyStudioInputError,
  });
  const owner = {
    accountUserId: "owner",
    organizationId: "org_tngo",
    isOwner: true,
    channels: [],
    actor: "owner@tngo.test",
  };
  await f.learning.enrolD1Free("course", "clerk:user_named");
  await f.learning.enrolD1Free("course", "clerk:user_unnamed");
  await f.learning.saveD1Progress("course", "lesson", "clerk:user_named", 100);
  f.raw
    .prepare(
      "INSERT INTO community_member_profiles(account_user_id,display_name,created_at,updated_at) VALUES (?,?,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)",
    )
    .run("clerk:user_named", "Ayanda Mokoena");
  const total = f.raw
    .prepare("SELECT COUNT(*) n FROM lessons WHERE course_id='course' AND status='published'")
    .get().n;
  const students = await studio.studioStudents(owner, "course");
  const named = students.find((student) => student.name === "Ayanda Mokoena");
  assert.ok(named);
  assert.equal(named.lessonsComplete, 1);
  assert.equal(named.lessonsTotal, total);
  assert.equal(students.find((student) => student !== named).name, null);
  assert.doesNotMatch(JSON.stringify(students), /clerk:user_/);
  assert.deepEqual(Object.keys(named).sort(), [
    "completion",
    "id",
    "lessonsComplete",
    "lessonsTotal",
    "name",
    "status",
  ]);
});
