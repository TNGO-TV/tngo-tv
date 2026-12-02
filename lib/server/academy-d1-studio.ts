import { getD1 } from "../../db";
import { AcademyStudioInputError, type AcademyStudioPrincipal } from "./academy-studio";
import { d1Quiz } from "./academy-d1-learning";
import { isQuizDefinition, type QuizDefinition } from "../domain/academy-assessment";
import type { D1Course, D1Lesson } from "./academy-d1";
const invalid = (message = "Invalid course change."): never => {
  throw new AcademyStudioInputError("ACADEMY_STUDIO_INVALID", message, 400);
};
const forbidden = (): never => {
  throw new AcademyStudioInputError(
    "ACADEMY_STUDIO_ACCESS_REQUIRED",
    "Course access required.",
    403,
  );
};
const conflict = (): never => {
  throw new AcademyStudioInputError(
    "ACADEMY_STUDIO_CONFLICT",
    "Course changed. Reload and retry.",
    409,
  );
};
/** Applies a course change only if the course is still at the version it was read at. The
 * version bump runs first in the same transaction; if it matched no row, json() on invalid
 * input aborts the batch, so none of the change is written. */
async function commitStudioChange(id: string, version: number, writes: D1PreparedStatement[]) {
  const db = getD1();
  try {
    await db.batch([
      db
        .prepare(
          "UPDATE courses SET version=version+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND version=?",
        )
        .bind(id, version),
      db.prepare("SELECT CASE WHEN changes()=0 THEN json('course version changed') END"),
      ...writes,
    ]);
  } catch (error) {
    if (
      /malformed JSON|course version changed/i.test(
        String(error instanceof Error ? error.message : error),
      )
    )
      conflict();
    throw error;
  }
}
const text = (v: unknown, max = 200) =>
  typeof v === "string" && v.trim() && v.length <= max ? v.trim() : invalid();
function instructor(p: AcademyStudioPrincipal) {
  if (
    !p.isOwner &&
    !p.channels.some(
      (c) => c.channelType === "instructor" && ["brand_admin", "brand_editor"].includes(c.role),
    )
  )
    forbidden();
}
export async function studioScope(p: AcademyStudioPrincipal, id: string) {
  instructor(p);
  const c = await getD1()
    .prepare("SELECT * FROM courses WHERE id=? AND organization_id=?")
    .bind(id, p.organizationId)
    .first<D1Course>();
  if (!c || (!p.isOwner && c.instructor_user_id !== p.accountUserId)) return forbidden();
  return c;
}
export async function studioCourses(p: AcademyStudioPrincipal) {
  instructor(p);
  return (
    await getD1()
      .prepare(
        "SELECT id,title AS name,status FROM courses WHERE organization_id=? AND (?=1 OR instructor_user_id=?) ORDER BY updated_at DESC,id",
      )
      .bind(p.organizationId, p.isOwner ? 1 : 0, p.accountUserId)
      .all<{ id: string; name: string; status: string }>()
  ).results;
}
export async function studioCourse(p: AcademyStudioPrincipal, id: string) {
  const c = await studioScope(p, id);
  const db = getD1();
  const rows = (
    await db
      .prepare("SELECT * FROM lessons WHERE course_id=? ORDER BY sequence,id")
      .bind(id)
      .all<D1Lesson>()
  ).results;
  const sections = (
    await db
      .prepare(
        "SELECT id,title,sequence FROM course_sections WHERE course_id=? ORDER BY sequence,id",
      )
      .bind(id)
      .all<{ id: string; title: string; sequence: number }>()
  ).results;
  const quizzes = (
    await Promise.all(
      rows
        .filter((l) => l.kind === "quiz")
        .map(async (l) => {
          const quiz = await d1Quiz(l.id, true);
          return quiz ? { lessonId: l.id, ...quiz } : null;
        }),
    )
  ).filter((q): q is NonNullable<typeof q> => q !== null);
  const pendingH5pReviews = p.isOwner
    ? (
        await db
          .prepare(
            `SELECT d.id,d.lesson_id AS lessonId,l.title FROM academy_h5p_drafts d JOIN lessons l ON l.id=d.lesson_id AND l.course_id=d.course_id WHERE d.course_id=? AND d.organization_id=? AND d.submitted_etag IS NOT NULL AND d.closed_at IS NULL AND d.expires_at>CURRENT_TIMESTAMP ORDER BY d.submitted_at DESC LIMIT 50`,
          )
          .bind(id, p.organizationId)
          .all<{ id: string; lessonId: string; title: string }>()
      ).results
    : [];
  return {
    pendingH5pReviews,
    isOwner: p.isOwner,
    version: c.version,
    channel: {
      id: c.id,
      name: c.title,
      slug: c.slug,
      is_published: c.status === "published",
      first_lesson_free: Boolean(c.first_lesson_free),
      free_requires_signin: Boolean(c.free_requires_signin),
    },
    sections,
    quizzes,
    assessmentAvailable: true,
    lessons: rows.map((l) => ({
      id: l.id,
      name: l.title,
      slide_category: l.kind,
      is_category: false,
      is_preview: Boolean(l.is_free),
      sequence: l.sequence,
      completion_time: l.duration_seconds / 3600,
      sectionId: l.section_id,
      tags: [
        ...(l.is_intro ? ["intro"] : []),
        ...(c.free_requires_signin ? ["sign-in-required"] : []),
      ],
      fileReady: Boolean(l.file_key),
      videoReady: Boolean(l.mux_playback_id),
    })),
    product: {
      id: c.id,
      name: c.title,
      list_price: c.price_minor / 100,
      currency_id: [0, "USD"] as [number, string],
    },
  };
}
export async function createStudioCourse(
  p: AcademyStudioPrincipal,
  input: Record<string, unknown>,
) {
  instructor(p);
  // A replayed create (same requestId) returns the course it already made.
  const requestId =
    typeof input.requestId === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.requestId)
      ? input.requestId.toLowerCase()
      : null;
  if (
    requestId &&
    (await getD1()
      .prepare("SELECT 1 FROM courses WHERE id=? AND organization_id=?")
      .bind(`course_${requestId}`, p.organizationId)
      .first())
  )
    return studioCourse(p, `course_${requestId}`);
  const id = `course_${requestId ?? crypto.randomUUID()}`;
  const title = text(input.name),
    channel = text(input.channel, 80),
    slug = `${
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80) || "course"
    }-${crypto.randomUUID().slice(0, 8)}`;
  if (!(await getD1().prepare("SELECT id FROM course_channels WHERE id=?").bind(channel).first()))
    return invalid();
  await getD1()
    .prepare(
      "INSERT INTO courses(id,organization_id,channel_id,instructor_user_id,slug,title) VALUES(?,?,?,?,?,?)",
    )
    .bind(id, p.organizationId, channel, p.accountUserId, slug, title)
    .run();
  return studioCourse(p, id);
}
export async function saveStudioQuiz(lessonId: string, value: unknown) {
  if (
    await getD1()
      .prepare("SELECT id FROM lessons WHERE id=? AND h5p_enabled=1")
      .bind(lessonId)
      .first()
  )
    return invalid("Use the interactive lesson editor.");
  if (!isQuizDefinition(value)) return invalid("Invalid quiz.");
  const d = value as QuizDefinition;
  if (d.policy.maxAttempts < 1 || d.policy.maxAttempts > 100 || d.questions.length > 100)
    return invalid("Choose one to 100 attempts.");
  for (const q of d.questions) {
    if (
      !["single", "multiple", "true_false", "ordering"].includes(q.kind) ||
      !q.title.trim() ||
      q.title.length > 2000 ||
      q.answers.length < 2 ||
      q.answers.length > 20 ||
      new Set(q.answers.map((a) => a.id)).size !== q.answers.length ||
      q.answers.some((a) => !a.title.trim() || a.title.length > 2000) ||
      !q.correct?.length ||
      new Set(q.correct).size !== q.correct.length ||
      q.correct.some((id) => !q.answers.some((a) => a.id === id)) ||
      (["single", "true_false"].includes(q.kind) && q.correct.length !== 1) ||
      (q.kind === "true_false" && q.answers.length !== 2) ||
      (q.kind === "ordering" && q.correct.length !== q.answers.length)
    )
      return invalid("Complete each question and answer.");
  }
  const db = getD1(),
    quiz = await db
      .prepare("SELECT id FROM quizzes WHERE lesson_id=?")
      .bind(lessonId)
      .first<{ id: string }>();
  if (!quiz) return invalid();
  if (await db.prepare("SELECT 1 FROM quiz_attempts WHERE quiz_id=? LIMIT 1").bind(quiz.id).first())
    return invalid("This quiz has attempts. Create a new lesson.");
  const statements = [
    db
      .prepare(
        "DELETE FROM quiz_answers WHERE question_id IN (SELECT id FROM quiz_questions WHERE quiz_id=?)",
      )
      .bind(quiz.id),
    db.prepare("DELETE FROM quiz_questions WHERE quiz_id=?").bind(quiz.id),
    db
      .prepare("UPDATE quizzes SET pass_mark=?,max_attempts=?,version=version+1 WHERE id=?")
      .bind(d.policy.passMark, d.policy.maxAttempts, quiz.id),
  ];
  d.questions.forEach((q, index) => {
    const qid = `${quiz.id}:q:${index + 1}`;
    statements.push(
      db
        .prepare(
          "INSERT INTO quiz_questions(id,quiz_id,prompt,kind,sequence,points) VALUES(?,?,?,?,?,?)",
        )
        .bind(
          qid,
          quiz.id,
          q.title,
          q.kind === "true_false" ? "boolean" : q.kind === "ordering" ? "order" : q.kind,
          index,
          q.points,
        ),
    );
    const answers =
      q.kind === "ordering"
        ? q.correct!.map((id) => q.answers.find((a) => a.id === id)!)
        : q.answers;
    answers.forEach((a, i) =>
      statements.push(
        db
          .prepare(
            "INSERT INTO quiz_answers(id,question_id,label,is_correct,sequence) VALUES(?,?,?,?,?)",
          )
          .bind(`${qid}:a:${i + 1}`, qid, a.title, q.correct!.includes(a.id) ? 1 : 0, i),
      ),
    );
  });
  await db.batch(statements);
}
function introWrites(courseId: string, lessonId: string) {
  const db = getD1();
  return [
    db
      .prepare(
        "UPDATE lessons SET is_intro=0,sequence=sequence+1 WHERE course_id=? AND is_intro=1 AND id<>?",
      )
      .bind(courseId, lessonId),
    db
      .prepare(
        "UPDATE lessons SET is_intro=1,is_free=1,h5p_enabled=0,sequence=0,section_id=NULL,version=version+1 WHERE id=? AND course_id=?",
      )
      .bind(lessonId, courseId),
  ];
}

// Only the upload endpoint calls this after Mux verifies the asset and its course binding.
export async function finishStudioVideoUpload(
  courseId: string,
  version: number,
  lessonId: string,
  asset: { duration: number; id: string; playbackId: string },
  asIntro: boolean,
) {
  const writes = [
    getD1()
      .prepare(
        "UPDATE lessons SET duration_seconds=?,mux_asset_id=?,mux_playback_id=?,status='ready',version=version+1 WHERE id=? AND course_id=?",
      )
      .bind(Math.ceil(asset.duration), asset.id, asset.playbackId, lessonId, courseId),
  ];
  if (asIntro) writes.push(...introWrites(courseId, lessonId));
  await commitStudioChange(courseId, version, writes);
}
export async function mutateStudioCourse(
  p: AcademyStudioPrincipal,
  id: string,
  input: Record<string, unknown>,
) {
  const course = await studioScope(p, id);
  const current = await studioCourse(p, id),
    db = getD1(),
    lesson = current.lessons.find((l) => l.id === input.lessonId);
  // A replayed add (same requestId) returns the course as it stands instead of adding twice.
  const requestId =
    typeof input.requestId === "string" &&
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(input.requestId)
      ? input.requestId.toLowerCase()
      : null;
  if (
    requestId &&
    input.action === "add" &&
    (await db
      .prepare("SELECT 1 FROM lessons WHERE id=? AND course_id=?")
      .bind(`lesson_${requestId}`, id)
      .first())
  )
    return current;
  if (
    requestId &&
    input.action === "section" &&
    (await db
      .prepare("SELECT 1 FROM course_sections WHERE id=? AND course_id=?")
      .bind(`section_${requestId}`, id)
      .first())
  )
    return current;
  // Every change is made against the course version the editor last read (compare-and-set).
  if (input.version !== course.version) return conflict();
  const writes: D1PreparedStatement[] = [];
  if (input.action === "add") {
    const kind = String(input.category);
    if (!["video", "slides", "document", "download", "quiz"].includes(kind)) return invalid();
    const lessonId = `lesson_${requestId ?? crypto.randomUUID()}`;
    const statements = [
      db
        .prepare(
          "INSERT INTO lessons(id,course_id,title,kind,sequence,h5p_enabled) VALUES(?,?,?,?,?,?)",
        )
        .bind(
          lessonId,
          id,
          text(input.name),
          kind,
          Math.max(0, ...current.lessons.map((l) => l.sequence)) + 1,
          ["video", "slides", "quiz"].includes(kind) ? 1 : 0,
        ),
    ];
    if (kind === "quiz")
      statements.push(
        db
          .prepare("INSERT INTO quizzes(id,lesson_id) VALUES(?,?)")
          .bind(`quiz_${crypto.randomUUID()}`, lessonId),
      );
    writes.push(...statements);
  } else if (input.action === "section") {
    writes.push(
      db
        .prepare("INSERT INTO course_sections(id,course_id,title,sequence) VALUES(?,?,?,?)")
        .bind(
          `section_${requestId ?? crypto.randomUUID()}`,
          id,
          text(input.name),
          current.sections.length,
        ),
    );
  } else if (input.action === "rename-section") {
    if (!current.sections.some((s) => s.id === input.sectionId)) return invalid();
    writes.push(
      db
        .prepare("UPDATE course_sections SET title=? WHERE id=? AND course_id=?")
        .bind(text(input.name), input.sectionId, id),
    );
  } else if (input.action === "assign-section") {
    if (
      !lesson ||
      lesson.tags.includes("intro") ||
      !current.sections.some((s) => s.id === input.sectionId)
    )
      return invalid();
    writes.push(
      db
        .prepare("UPDATE lessons SET section_id=? WHERE id=? AND course_id=?")
        .bind(input.sectionId, lesson.id, id),
    );
  } else if (input.action === "reorder") {
    const ids = input.ids;
    if (
      !Array.isArray(ids) ||
      ids.length !== current.lessons.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !current.lessons.some((l) => l.id === id))
    )
      return invalid();
    const intro = current.lessons.find((l) => l.tags.includes("intro"));
    if (intro && ids[0] !== intro.id) return invalid("Intro stays first.");
    writes.push(
      ...ids.map((lessonId, i) =>
        db
          .prepare("UPDATE lessons SET sequence=?,version=version+1 WHERE id=? AND course_id=?")
          .bind(i, lessonId, id),
      ),
    );
  } else if (input.action === "preview") {
    if (
      !lesson ||
      typeof input.free !== "boolean" ||
      (lesson.tags.includes("intro") && !input.free)
    )
      return invalid();
    writes.push(
      db
        .prepare("UPDATE lessons SET is_free=?,version=version+1 WHERE id=? AND course_id=?")
        .bind(input.free ? 1 : 0, lesson.id, id),
    );
  } else if (input.action === "first-free") {
    if (typeof input.free !== "boolean") return invalid();
    writes.push(
      db.prepare("UPDATE courses SET first_lesson_free=? WHERE id=?").bind(input.free ? 1 : 0, id),
    );
  } else if (input.action === "rename") {
    if (!lesson) return invalid();
    writes.push(
      db
        .prepare("UPDATE lessons SET title=?,version=version+1 WHERE id=? AND course_id=?")
        .bind(text(input.name), lesson.id, id),
    );
  } else if (input.action === "signin") {
    if (typeof input.required !== "boolean") return invalid();
    writes.push(
      db
        .prepare("UPDATE courses SET free_requires_signin=? WHERE id=?")
        .bind(input.required ? 1 : 0, id),
    );
  } else if (input.action === "intro") {
    if (
      !lesson ||
      lesson.slide_category !== "video" ||
      !lesson.videoReady ||
      lesson.completion_time <= 0 ||
      lesson.completion_time > 120 / 3600
    )
      return invalid("Intro must be a video of two minutes or less.");
    writes.push(...introWrites(id, lesson.id));
  } else if (input.action === "pricing") {
    if (
      typeof input.price !== "number" ||
      !Number.isFinite(input.price) ||
      input.price < 0 ||
      input.price > 1000000
    )
      return invalid();
    writes.push(
      db
        .prepare("UPDATE courses SET price_minor=?,currency='USD' WHERE id=?")
        .bind(Math.round(input.price * 100), id),
    );
  } else if (input.action === "attempts") {
    // How many tries a learner has at a quiz lesson (the Quiz builder's Attempts). Like the pass
    // mark, it reaches learners with the lesson's next publication.
    if (
      !lesson ||
      lesson.slide_category !== "quiz" ||
      typeof input.attempts !== "number" ||
      !Number.isInteger(input.attempts) ||
      input.attempts < 1 ||
      input.attempts > 100
    )
      return invalid("Choose one to 100 attempts.");
    writes.push(
      db
        .prepare("UPDATE quizzes SET max_attempts=? WHERE lesson_id=?")
        .bind(input.attempts, lesson.id),
    );
  } else if (input.action === "question") {
    if (!lesson || lesson.slide_category !== "quiz") return invalid();
    await saveStudioQuiz(lesson.id, input.definition);
  } else if (input.action === "publish") {
    if (!p.isOwner) return forbidden();
    const intro = current.lessons.find((l) => l.tags.includes("intro"));
    if (!intro?.videoReady) return invalid("Upload the course intro first.");
    const h5p = (
      await db
        .prepare(
          "SELECT id,h5p_publication_id FROM lessons WHERE course_id=? AND h5p_enabled=1 AND status<>'archived'",
        )
        .bind(id)
        .all<{ id: string; h5p_publication_id: string | null }>()
    ).results;
    if (h5p.some((l) => !l.h5p_publication_id))
      return invalid("Review each interactive lesson before publication.");
    if (
      current.lessons
        .filter((l) => !h5p.some((h) => h.id === l.id))
        .some((l) =>
          l.slide_category === "video"
            ? !l.videoReady
            : ["slides", "document", "download"].includes(l.slide_category)
              ? !l.fileReady
              : false,
        )
    )
      return invalid("Finish lesson uploads first.");
    if (
      current.quizzes
        .filter((q) => !h5p.some((h) => h.id === q.lessonId))
        .some((q) => q.questions.length === 0)
    )
      return invalid("Add quiz questions first.");
    writes.push(
      db
        .prepare("UPDATE lessons SET status='published' WHERE course_id=? AND status<>'archived'")
        .bind(id),
      db
        .prepare("UPDATE courses SET status='published',updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(id),
    );
  } else if (input.action === "unpublish")
    writes.push(
      db
        .prepare("UPDATE courses SET status='draft',updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(id),
    );
  else return invalid();
  await commitStudioChange(id, course.version, writes);
  return studioCourse(p, id);
}

export async function studioStudents(p: AcademyStudioPrincipal, id: string) {
  await studioScope(p, id);
  return (
    await getD1()
      .prepare(
        "SELECT e.id,e.account_user_id,e.status AS member_status,e.enrolled_at AS create_date,COALESCE((SELECT AVG(COALESCE(p.percent,0)) FROM lessons l LEFT JOIN lesson_progress p ON p.lesson_id=l.id AND p.enrolment_id=e.id WHERE l.course_id=e.course_id AND l.status='published'),0) completion,(SELECT COUNT(*) FROM lessons l JOIN lesson_progress p ON p.lesson_id=l.id AND p.enrolment_id=e.id WHERE l.course_id=e.course_id AND l.status='published' AND p.percent>=100) lessons_complete,(SELECT COUNT(*) FROM lessons l WHERE l.course_id=e.course_id AND l.status='published') lessons_total,(SELECT m.display_name FROM community_member_profiles m WHERE m.account_user_id=e.account_user_id) display_name FROM enrolments e WHERE e.course_id=? ORDER BY e.enrolled_at DESC LIMIT 1000",
      )
      .bind(id)
      .all<{
        id: string;
        account_user_id: string;
        completion: number;
        lessons_complete: number;
        lessons_total: number;
        display_name: string | null;
        member_status: string;
        create_date: string;
      }>()
  ).results.map((e) => ({
    // The learner's member name; the account id stays on the server.
    id: e.id,
    name: e.display_name,
    completion: Math.round(e.completion),
    lessonsComplete: e.lessons_complete,
    lessonsTotal: e.lessons_total,
    status: e.member_status,
  }));
}
export async function studioAnalytics(p: AcademyStudioPrincipal, id: string, from: string) {
  await studioScope(p, id);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !Number.isFinite(Date.parse(from))) return invalid();
  const db = getD1();
  const payments = await db
    .prepare(
      "SELECT COALESCE(SUM(CASE WHEN status='paid' THEN amount_minor ELSE 0 END),0) revenue,COALESCE(SUM(CASE WHEN status='refunded' THEN amount_minor ELSE 0 END),0) refunds,COUNT(CASE WHEN status='paid' THEN 1 END) purchases FROM academy_d1_checkouts WHERE course_id=? AND created_at>=?",
    )
    .bind(id, from)
    .first<{ revenue: number; refunds: number; purchases: number }>();
  const students = await db
    .prepare(
      "SELECT COUNT(CASE WHEN enrolled_at>=? THEN 1 END) enrolments,COUNT(CASE WHEN status='active' THEN 1 END) activeStudents FROM enrolments WHERE course_id=?",
    )
    .bind(from, id)
    .first<{ enrolments: number; activeStudents: number }>();
  const rating = await db
    .prepare(
      "SELECT AVG(r.rating) rating FROM course_reviews r JOIN enrolments e ON e.id=r.enrolment_id WHERE e.course_id=? AND r.created_at>=? AND e.status='completed'",
    )
    .bind(id, from)
    .first<{ rating: number | null }>();
  const views = (
    await db
      .prepare(
        "SELECT kind,COUNT(*) n FROM academy_lesson_views WHERE course_id=? AND created_at>=? GROUP BY kind",
      )
      .bind(id, from)
      .all<{ kind: string; n: number }>()
  ).results;
  const lessons = (
    await db
      .prepare(
        "SELECT l.id,l.title,l.kind type,(SELECT COUNT(*) FROM lesson_progress p WHERE p.lesson_id=l.id AND p.updated_at>=?) viewed,(SELECT COUNT(*) FROM lesson_progress p WHERE p.lesson_id=l.id AND p.percent=100 AND p.updated_at>=?) completed,(SELECT AVG(a.passed)*100 FROM quiz_attempts a JOIN quizzes q ON q.id=a.quiz_id WHERE q.lesson_id=l.id AND a.created_at>=?) passRate FROM lessons l WHERE l.course_id=? ORDER BY sequence,id",
      )
      .bind(from, from, from, id)
      .all<{
        id: string;
        title: string;
        type: string;
        viewed: number;
        completed: number;
        passRate: number | null;
      }>()
  ).results;
  return {
    from,
    currency: "USD",
    revenue: (payments?.revenue ?? 0) / 100,
    refunds: (payments?.refunds ?? 0) / 100,
    purchases: payments?.purchases ?? 0,
    enrolments: students?.enrolments ?? 0,
    activeStudents: students?.activeStudents ?? 0,
    averageRating: rating?.rating ?? null,
    introViews: views.find((v) => v.kind === "intro")?.n ?? 0,
    freeLessonViews: views.find((v) => v.kind === "free_lesson")?.n ?? 0,
    lessons,
  };
}
