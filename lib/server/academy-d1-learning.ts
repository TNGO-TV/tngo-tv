import { getD1 } from "../../db";
import {
  academyFailure,
  rawCourse,
  authorizeD1Lesson,
  d1CourseAccess,
  d1LearnerCourse,
} from "./academy-d1";
import { sha256Hex } from "./crypto";
import type { QuizDefinition, QuizAnswer } from "../domain/academy-assessment";
import { quizAnswerComplete } from "../domain/academy-assessment";

export async function enrolD1Free(courseId: string, userId: string) {
  const course = await rawCourse(courseId);
  if (!course) return academyFailure();
  if (course.price_minor !== 0) return academyFailure("Checkout required.", 409);
  const db = getD1();
  await db
    .prepare(
      "INSERT OR IGNORE INTO enrolments(id,course_id,account_user_id,source) SELECT ?,id,?,'free' FROM courses WHERE id=? AND organization_id='org_tngo' AND status='published' AND price_minor=0",
    )
    .bind(`enrol_${crypto.randomUUID()}`, userId, courseId)
    .run();
  const access = await d1CourseAccess(courseId, userId);
  if (!access) return academyFailure("Course access unavailable.", 409);
  return {
    enrollment: { id: access.enrollmentId, courseId, status: access.status },
    enrollmentId: access.enrollmentId,
    courseId,
    status: access.status,
  };
}
export async function completeD1Course(enrollmentId: string, courseId: string) {
  const db = getD1();
  await db.batch([
    db
      .prepare(
        "UPDATE enrolments SET status='completed',completed_at=CURRENT_TIMESTAMP WHERE id=? AND status='active' AND EXISTS(SELECT 1 FROM lessons WHERE course_id=? AND status='published') AND NOT EXISTS(SELECT 1 FROM lessons l WHERE l.course_id=? AND l.status='published' AND NOT EXISTS(SELECT 1 FROM lesson_progress p WHERE p.enrolment_id=enrolments.id AND p.lesson_id=l.id AND p.percent=100))",
      )
      .bind(enrollmentId, courseId, courseId),
    db
      .prepare(
        "INSERT OR IGNORE INTO certificates(id,enrolment_id) SELECT ?,id FROM enrolments WHERE id=? AND status='completed'",
      )
      .bind(`certificate_${crypto.randomUUID()}`, enrollmentId),
  ]);
}
export async function saveD1Progress(
  courseId: string,
  lessonId: string,
  userId: string,
  percent = 100,
  quizPassed = false,
) {
  if (!Number.isInteger(percent) || percent < 0 || percent > 100)
    return academyFailure("Invalid progress.", 400);
  const { lesson, enrollmentId } = await authorizeD1Lesson(courseId, lessonId, userId);
  if (lesson.h5p_enabled) return academyFailure("Complete the reviewed interactive lesson.", 409);
  if (lesson.kind === "quiz" && !quizPassed)
    return academyFailure("Pass the quiz to complete.", 409);
  await getD1()
    .prepare(
      `INSERT INTO lesson_progress(enrolment_id,lesson_id,course_id,percent,completed_at)
 SELECT ?,l.id,l.course_id,?,CASE WHEN ?=100 THEN CURRENT_TIMESTAMP ELSE NULL END FROM lessons l JOIN courses c ON c.id=l.course_id
 JOIN enrolments e ON e.id=? AND e.course_id=c.id WHERE l.id=? AND c.organization_id='org_tngo' AND c.status='published' AND l.status='published' AND e.account_user_id=? AND e.status IN ('active','completed')
 ON CONFLICT(enrolment_id,lesson_id) DO UPDATE SET percent=MAX(lesson_progress.percent,excluded.percent),completed_at=CASE WHEN excluded.percent=100 THEN COALESCE(lesson_progress.completed_at,CURRENT_TIMESTAMP) ELSE lesson_progress.completed_at END,version=lesson_progress.version+1,updated_at=CURRENT_TIMESTAMP`,
    )
    .bind(enrollmentId, percent, percent, enrollmentId, lessonId, userId)
    .run();
  await completeD1Course(enrollmentId, courseId);
  const payload = await d1LearnerCourse(courseId, userId);
  const progress = payload?.course.modules
    .flatMap((m) => m.lessons)
    .find((l) => l.id === lessonId)?.progress;
  return { progress, enrollmentStatus: payload?.enrollment.status, replayed: false };
}
export async function d1Quiz(
  lessonId: string,
  includeAnswers = false,
): Promise<(QuizDefinition & { sourceVersion: number }) | null> {
  const db = getD1();
  const quiz = await db
    .prepare("SELECT * FROM quizzes WHERE lesson_id=?")
    .bind(lessonId)
    .first<{ id: string; pass_mark: number; max_attempts: number; version: number }>();
  if (!quiz) return null;
  const questions = (
    await db
      .prepare("SELECT * FROM quiz_questions WHERE quiz_id=? ORDER BY sequence,id")
      .bind(quiz.id)
      .all<{ id: string; prompt: string; kind: string; points: number; sequence: number }>()
  ).results;
  const full = await Promise.all(
    questions.map(async (q) => {
      const answers = (
        await db
          .prepare("SELECT * FROM quiz_answers WHERE question_id=? ORDER BY sequence,id")
          .bind(q.id)
          .all<{ id: string; label: string; is_correct: number; sequence: number }>()
      ).results;
      return {
        id: q.sequence + 1,
        title: q.prompt,
        kind: (q.kind === "boolean" ? "true_false" : q.kind === "order" ? "ordering" : q.kind) as
          "single" | "multiple" | "true_false" | "ordering",
        points: q.points,
        answers: answers.map((a) => ({ id: Number(a.id.split(":").at(-1)), title: a.label })),
        correct: answers
          .filter((a) => q.kind === "order" || a.is_correct)
          .map((a) => Number(a.id.split(":").at(-1))),
      };
    }),
  );
  const revision = await sha256Hex(JSON.stringify({ quiz, questions: full }));
  return {
    version: 1,
    revision,
    sourceVersion: quiz.version,
    policy: { passMark: quiz.pass_mark, maxAttempts: quiz.max_attempts },
    questions: includeAnswers
      ? full
      : full.map(({ correct: _correct, ...q }) => {
          void _correct;
          return q;
        }),
  };
}
export async function d1LessonContent(courseId: string, lessonId: string, userId: string) {
  const { lesson } = await authorizeD1Lesson(courseId, lessonId, userId);
  return {
    ...(await readD1LessonContent(lessonId, lesson.body, courseId)),
    h5p: Boolean(lesson.h5p_enabled),
    h5pPublicationId: lesson.h5p_publication_id ?? null,
  };
}
export async function readD1LessonContent(
  lessonId: string,
  body: string,
  courseId: string,
  preview = false,
) {
  const db = getD1();
  const resources = (
    await db
      .prepare(
        "SELECT id,title AS name FROM lesson_resources WHERE lesson_id=? ORDER BY sequence,id",
      )
      .bind(lessonId)
      .all<{ id: string; name: string }>()
  ).results;
  const interactions = (
    await db
      .prepare(
        "SELECT id,kind,start_ms AS startMs,end_ms AS endMs,payload_json FROM lesson_interactions WHERE lesson_id=? ORDER BY start_ms",
      )
      .bind(lessonId)
      .all<{ id: string; kind: string; startMs: number; endMs: number; payload_json: string }>()
  ).results;
  return {
    assessment: await d1Quiz(lessonId),
    questions: [],
    article: body || null,
    resources: resources.map((r) => ({
      ...r,
      href: preview
        ? `/api/academy/courses/${courseId}/preview/${lessonId}/file?resource=${encodeURIComponent(r.id)}`
        : `/api/academy/learner/courses/${courseId}/lessons/${lessonId}/file?resource=${encodeURIComponent(r.id)}`,
    })),
    interactions: interactions.map(({ payload_json, ...i }) => ({
      ...i,
      payload: JSON.parse(payload_json) as Record<string, unknown>,
    })),
  };
}
export async function submitD1Quiz(
  courseId: string,
  lessonId: string,
  userId: string,
  input: unknown,
) {
  const { lesson, enrollmentId } = await authorizeD1Lesson(courseId, lessonId, userId);
  if (lesson.kind !== "quiz" || lesson.h5p_enabled) return academyFailure();
  if (!input || typeof input !== "object") return academyFailure("Invalid answers.", 400);
  const data = input as { revision?: string; answers?: QuizAnswer[] };
  const definition = await d1Quiz(lessonId, true);
  if (
    !definition ||
    !definition.questions.length ||
    data.revision !== definition.revision ||
    !Array.isArray(data.answers)
  )
    return academyFailure("Reload this quiz.", 409);
  if (
    data.answers.length !== definition.questions.length ||
    new Set(data.answers.map((a) => a.questionId)).size !== data.answers.length
  )
    return academyFailure("Answer each question.", 400);
  let total = 0,
    points = 0;
  for (const q of definition.questions) {
    const a = data.answers.find((a) => a.questionId === q.id);
    if (!quizAnswerComplete(q, a)) return academyFailure("Answer each question.", 400);
    total += q.points;
    const submitted = a!.answerIds!;
    const correct = q.correct ?? [];
    if (
      submitted.length === correct.length &&
      (q.kind === "ordering"
        ? submitted.every((id, i) => id === correct[i])
        : submitted.every((id) => correct.includes(id)))
    )
      points += q.points;
  }
  const score = Math.floor((points / total) * 100),
    passed = score >= definition.policy.passMark;
  const db = getD1();
  const q = await db
    .prepare("SELECT id FROM quizzes WHERE lesson_id=?")
    .bind(lessonId)
    .first<{ id: string }>();
  if (!q) return academyFailure();
  const id = `attempt_${crypto.randomUUID()}`;
  const saved = await db
    .prepare(
      `INSERT INTO quiz_attempts(id,quiz_id,enrolment_id,attempt_number,score,passed,answers_json)
 SELECT ?,q.id,?,COALESCE((SELECT MAX(attempt_number) FROM quiz_attempts WHERE quiz_id=q.id AND enrolment_id=?),0)+1,?,?,? FROM quizzes q
 WHERE q.id=? AND q.version=? AND q.max_attempts>(SELECT COUNT(*) FROM quiz_attempts WHERE quiz_id=q.id AND enrolment_id=?)`,
    )
    .bind(
      id,
      enrollmentId,
      enrollmentId,
      score,
      passed ? 1 : 0,
      JSON.stringify(data.answers),
      q.id,
      definition.sourceVersion,
      enrollmentId,
    )
    .run();
  if (!saved.meta.changes) return academyFailure("No attempts remaining.", 409);
  if (passed) await saveD1Progress(courseId, lessonId, userId, 100, true);
  const count = await db
    .prepare("SELECT COUNT(*) n FROM quiz_attempts WHERE quiz_id=? AND enrolment_id=?")
    .bind(q.id, enrollmentId)
    .first<{ n: number }>();
  return {
    passed,
    completed: passed,
    score,
    passMark: definition.policy.passMark,
    attempts: count!.n,
    points,
    totalPoints: total,
    pointsAwarded: points,
    canRetry: count!.n < definition.policy.maxAttempts,
  };
}
export async function d1Annotations(userId: string, lessonId: string) {
  return (
    await getD1()
      .prepare(
        "SELECT id,kind,timestamp_ms AS timestampMs,body,version FROM lesson_annotations WHERE account_user_id=? AND lesson_id=? ORDER BY timestamp_ms,id LIMIT 200",
      )
      .bind(userId, lessonId)
      .all()
  ).results;
}
export async function saveD1Annotation(
  userId: string,
  lessonId: string,
  input: Record<string, unknown>,
) {
  if (
    typeof input.id !== "string" ||
    !/^[a-z0-9_-]{1,100}$/i.test(input.id) ||
    !["note", "bookmark"].includes(String(input.kind)) ||
    !Number.isSafeInteger(input.timestampMs) ||
    Number(input.timestampMs) < 0 ||
    typeof input.body !== "string" ||
    input.body.length > 10000 ||
    !Number.isSafeInteger(input.version)
  )
    return academyFailure("Invalid note.", 400);
  const db = getD1();
  const result =
    input.version === 0
      ? await db
          .prepare(
            "INSERT OR IGNORE INTO lesson_annotations(id,account_user_id,lesson_id,kind,timestamp_ms,body) VALUES(?,?,?,?,?,?)",
          )
          .bind(input.id, userId, lessonId, input.kind, input.timestampMs, input.body.trim())
          .run()
      : await db
          .prepare(
            "UPDATE lesson_annotations SET body=?,timestamp_ms=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND account_user_id=? AND lesson_id=? AND version=?",
          )
          .bind(input.body.trim(), input.timestampMs, input.id, userId, lessonId, input.version)
          .run();
  if (!result.meta.changes) return academyFailure("Note changed. Reload and retry.", 409);
  return d1Annotations(userId, lessonId);
}
