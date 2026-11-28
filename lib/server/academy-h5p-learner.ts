import { getD1 } from "../../db";
import { authorizeD1Lesson, academyFailure } from "./academy-d1";
import { academyH5pRelease } from "./academy-h5p-release";
import { sha256Hex } from "./crypto";
import type { H5pSnapshot } from "./academy-h5p-publication";
import { gradeH5p, h5pQuestions } from "./academy-h5p-assessment";
import { completeD1Course } from "./academy-d1-learning";
export async function learnerH5pSnapshot(
  bucket: R2Bucket,
  courseId: string,
  lessonId: string,
  userId: string,
) {
  const access = await authorizeD1Lesson(courseId, lessonId, userId);
  const row = await getD1()
    .prepare(
      `SELECT p.* FROM lessons l JOIN academy_h5p_publications p ON p.id=l.h5p_publication_id
    AND p.lesson_id=l.id AND p.course_id=l.course_id WHERE l.id=? AND l.course_id=? AND l.h5p_enabled=1`,
    )
    .bind(lessonId, courseId)
    .first<{ id: string; object_prefix: string; manifest_sha256: string; release_id: string }>();
  if (!row || row.release_id !== academyH5pRelease.id)
    return academyFailure("Reviewed lesson unavailable.", 409);
  const object = await bucket.get(row.object_prefix + "manifest.json");
  if (!object || object.size > 2 * 1024 * 1024)
    return academyFailure("Reviewed lesson unavailable.", 503);
  const bytes = await object.arrayBuffer();
  if ((await sha256Hex(bytes)) !== row.manifest_sha256)
    return academyFailure("Reviewed lesson integrity failed.", 503);
  const snapshot = JSON.parse(new TextDecoder().decode(bytes)) as H5pSnapshot;
  if (snapshot.releaseId !== row.release_id)
    return academyFailure("Reviewed lesson version changed.", 409);
  return { ...access, publication: row, snapshot };
}
export async function submitH5pAnswers(
  bucket: R2Bucket,
  courseId: string,
  lessonId: string,
  userId: string,
  input: unknown,
) {
  const { enrollmentId, publication, snapshot } = await learnerH5pSnapshot(
    bucket,
    courseId,
    lessonId,
    userId,
  );
  if (
    !input ||
    typeof input !== "object" ||
    !("publicationId" in input) ||
    input.publicationId !== publication.id
  )
    return academyFailure("Reload the reviewed lesson.", 409);
  const questions = h5pQuestions(snapshot.parameters),
    result = gradeH5p(questions, input),
    db = getD1();
  // gradeH5p has already validated every raw answer against this snapshot.
  const body = input as unknown as {
    submissionId?: unknown;
    answers: Array<{ id: string; response: string }>;
  };
  if (
    body.submissionId !== undefined &&
    (typeof body.submissionId !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(body.submissionId))
  )
    return academyFailure("Invalid lesson submission.", 400);
  const submissionId =
    typeof body.submissionId === "string" ? body.submissionId.toLowerCase() : null;
  const answers = JSON.stringify({
    publicationId: publication.id,
    answers: questions.map((question) => {
      const answer = body.answers.find((answer) => answer.id === question.id)!;
      return { id: question.id, response: answer.response };
    }),
  });
  const quiz = await db
    .prepare("SELECT id,pass_mark,max_attempts FROM quizzes WHERE lesson_id=?")
    .bind(lessonId)
    .first<{ id: string; pass_mark: number; max_attempts: number }>();
  if (!quiz) return academyFailure("Reviewed assessment unavailable.", 409);
  const passed = result.score >= snapshot.policy.passMark,
    attempt = `attempt_${crypto.randomUUID()}`;
  const inserted = await db
    .prepare(
      `INSERT INTO quiz_attempts(id,quiz_id,enrolment_id,attempt_number,score,passed,answers_json,h5p_publication_id,h5p_submission_id)
    SELECT ?,q.id,e.id,COALESCE((SELECT MAX(attempt_number) FROM quiz_attempts WHERE quiz_id=q.id AND enrolment_id=e.id),0)+1,?,?,?,?,?
    FROM quizzes q JOIN lessons l ON l.id=q.lesson_id JOIN courses c ON c.id=l.course_id JOIN enrolments e ON e.course_id=c.id
    WHERE q.id=? AND l.h5p_publication_id=? AND l.status='published' AND c.status='published' AND c.organization_id='org_tngo'
    AND e.id=? AND e.account_user_id=? AND e.status IN('active','completed')
    AND ?>(SELECT COUNT(*) FROM quiz_attempts WHERE quiz_id=q.id AND enrolment_id=e.id)
    ON CONFLICT(enrolment_id,h5p_publication_id,h5p_submission_id) DO NOTHING`,
    )
    .bind(
      attempt,
      result.score,
      passed ? 1 : 0,
      answers,
      publication.id,
      submissionId,
      quiz.id,
      publication.id,
      enrollmentId,
      userId,
      snapshot.policy.maxAttempts,
    )
    .run();
  if (!inserted.meta.changes) {
    const prior = submissionId
      ? await db
          .prepare(
            "SELECT answers_json FROM quiz_attempts WHERE enrolment_id=? AND h5p_publication_id=? AND h5p_submission_id=?",
          )
          .bind(enrollmentId, publication.id, submissionId)
          .first<{ answers_json: string }>()
      : null;
    if (!prior) return academyFailure("No attempts remaining or lesson access changed.", 409);
    if (prior.answers_json !== answers)
      return academyFailure("This submission already contains different answers.", 409);
  }
  if (passed) {
    await db
      .prepare(
        `INSERT INTO lesson_progress(enrolment_id,lesson_id,course_id,percent,completed_at)
      SELECT e.id,l.id,l.course_id,100,CURRENT_TIMESTAMP FROM lessons l JOIN enrolments e ON e.course_id=l.course_id JOIN courses c ON c.id=l.course_id
      WHERE l.id=? AND l.h5p_publication_id=? AND l.status='published' AND c.status='published' AND c.organization_id='org_tngo'
      AND e.id=? AND e.account_user_id=? AND e.status IN('active','completed')
      ON CONFLICT(enrolment_id,lesson_id) DO UPDATE SET percent=100,completed_at=COALESCE(lesson_progress.completed_at,CURRENT_TIMESTAMP),version=lesson_progress.version+1
      WHERE lesson_progress.percent<100 OR lesson_progress.completed_at IS NULL`,
      )
      .bind(lessonId, publication.id, enrollmentId, userId)
      .run();
    await completeD1Course(enrollmentId, courseId);
  }
  const used = await db
    .prepare("SELECT COUNT(*) AS n FROM quiz_attempts WHERE quiz_id=? AND enrolment_id=?")
    .bind(quiz.id, enrollmentId)
    .first<{ n: number }>();
  // The learner's result panel shows the reviewed pass mark and the attempts still allowed.
  return {
    ...result,
    passed,
    publicationId: publication.id,
    passMark: snapshot.policy.passMark,
    attemptsRemaining: Math.max(0, snapshot.policy.maxAttempts - Number(used?.n ?? 0)),
  };
}
