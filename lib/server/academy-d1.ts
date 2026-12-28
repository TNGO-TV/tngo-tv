import { getD1 } from "../../db";
import { accountSubjectScope } from "../domain/account-scope";
import { cursorPage, readPageCursor } from "../domain/page-cursor";
import type {
  PublishedAcademyCourse,
  PublishedAcademyCourseDetail,
  LearnerAcademyCourse,
} from "./academy-public";
import { AcademyLearnerInputError } from "./academy-learner";

export const academyFailure = (message = "Course access required.", status = 404): never => {
  throw new AcademyLearnerInputError("ACADEMY_UNAVAILABLE", message, status);
};
export type D1Lesson = {
  id: string;
  course_id: string;
  section_id: string | null;
  title: string;
  description: string;
  kind: string;
  is_free: number;
  is_intro: number;
  sequence: number;
  duration_seconds: number;
  mux_playback_id: string | null;
  mux_asset_id: string | null;
  file_key: string | null;
  body: string;
  status: string;
  h5p_enabled?: number;
  h5p_publication_id?: string | null;
};
export type D1Course = {
  id: string;
  organization_id: string;
  channel_id: string;
  instructor_user_id: string;
  instructor_name: string;
  slug: string;
  title: string;
  summary: string;
  description: string;
  level: string;
  price_minor: number;
  currency: string;
  status: string;
  first_lesson_free: number;
  free_requires_signin: number;
  cover_key: string | null;
  version: number;
};
export type D1Enrolment = {
  id: string;
  course_id: string;
  account_user_id: string;
  status: "active" | "completed" | "revoked";
  enrolled_at: string;
  completed_at: string | null;
};
export async function rawCourse(id: string) {
  return getD1()
    .prepare(
      "SELECT * FROM courses WHERE id=? AND organization_id='org_tngo' AND status='published'",
    )
    .bind(id)
    .first<D1Course>();
}
export async function rawLessons(courseId: string) {
  return (
    await getD1()
      .prepare(
        "SELECT * FROM lessons WHERE course_id=? AND status='published' ORDER BY sequence,id",
      )
      .bind(courseId)
      .all<D1Lesson>()
  ).results;
}
type CourseCardRow = D1Course & {
  lessonCount: number;
  duration: number;
  channelName: string | null;
};

const courseCardSelect = `SELECT course.*, channel.name AS channelName,
  COUNT(lesson.id) AS lessonCount, COALESCE(SUM(lesson.duration_seconds), 0) AS duration
  FROM courses course
  LEFT JOIN course_channels channel ON channel.id = course.channel_id
  LEFT JOIN lessons lesson ON lesson.course_id = course.id AND lesson.status = 'published'
  WHERE course.organization_id = 'org_tngo' AND course.status = 'published'`;

function card(row: CourseCardRow): PublishedAcademyCourse {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    shortDescription: row.summary,
    description: row.description,
    level: row.level,
    accessModel: row.price_minor > 0 ? "paid" : "free",
    priceMinor: row.price_minor,
    currency: "USD",
    estimatedDurationMinutes: row.duration ? Math.ceil(row.duration / 60) : null,
    lessonCount: row.lessonCount,
    instructorName: row.instructor_name || null,
    academyChannelName: row.channelName ?? "",
    academyChannelSlug: row.channel_id,
    coverUrl: row.cover_key ? `/api/academy/covers/${encodeURIComponent(row.slug)}` : null,
    testCheckoutAvailable: row.price_minor > 0,
  };
}
export async function listD1PublishedCourses(
  channelSlug?: string,
): Promise<PublishedAcademyCourse[]> {
  const filter = channelSlug === undefined ? "" : " AND course.channel_id = ?";
  const rows = await getD1()
    .prepare(`${courseCardSelect}${filter} GROUP BY course.id ORDER BY course.title, course.id`)
    .bind(...(channelSlug === undefined ? [] : [channelSlug]))
    .all<CourseCardRow>();
  return rows.results.map(card);
}
export async function getD1PublishedCourse(
  value: string,
  lookup: "slug" | "id" = "slug",
): Promise<PublishedAcademyCourseDetail | null> {
  const column = lookup === "id" ? "course.id" : "course.slug";
  const row = await getD1()
    .prepare(`${courseCardSelect} AND ${column} = ? GROUP BY course.id`)
    .bind(value)
    .first<CourseCardRow>();
  if (!row) return null;
  const [lessons, sections, reviews, resources] = await Promise.all([
    rawLessons(row.id),
    getD1()
      .prepare("SELECT * FROM course_sections WHERE course_id=? ORDER BY sequence,id")
      .bind(row.id)
      .all<{ id: string; title: string; sequence: number }>(),
    getD1()
      .prepare(
        "SELECT r.id,r.rating,r.body AS feedback,'' AS author FROM course_reviews r JOIN enrolments e ON e.id=r.enrolment_id WHERE e.course_id=? AND e.status='completed' ORDER BY r.created_at DESC LIMIT 30",
      )
      .bind(row.id)
      .all<{ id: string; rating: number; feedback: string; author: string }>(),
    getD1()
      .prepare(
        `
        SELECT COUNT(*) AS count
        FROM lesson_resources resource
        JOIN lessons lesson ON lesson.id = resource.lesson_id
        WHERE lesson.course_id = ? AND lesson.status = 'published' AND resource.file_key <> ''
      `,
      )
      .bind(row.id)
      .first<{ count: number }>(),
  ]);
  const first = lessons.find((l) => !l.is_intro);
  const groups = [{ id: "", title: "Course content", sequence: -1 }, ...sections.results];
  return {
    ...card(row),
    downloadCount:
      (resources?.count ?? 0) +
      lessons.filter((lesson) => lesson.kind === "download" && lesson.file_key).length,
    outcomes: [],
    audience: "",
    prerequisites: "",
    essentials: "",
    recommendedTools: "",
    reviews: reviews.results,
    faq: [],
    modules: groups
      .map((section) => ({
        id: section.id || `outline_${row.id}`,
        title: section.title,
        summary: "",
        position: section.sequence,
        lessons: lessons
          .filter((l) => (l.section_id ?? "") === section.id)
          .map((l) => ({
            id: l.id,
            slug: l.id,
            title: l.title,
            description: l.description,
            lessonType: l.kind,
            h5p: Boolean(l.h5p_enabled),
            durationMs: l.duration_seconds * 1000,
            previewAvailable: Boolean(
              l.is_free || l.is_intro || (row.first_lesson_free && first?.id === l.id),
            ),
            isIntro: Boolean(l.is_intro),
            requiresSignIn: !l.is_intro && Boolean(row.free_requires_signin),
            position: l.sequence,
          })),
      }))
      .filter((g) => g.lessons.length),
  };
}
export async function d1CourseAccess(courseId: string, userId: string) {
  if (!userId) return null;
  return getD1()
    .prepare(
      "SELECT e.id AS enrollmentId,e.status FROM enrolments e JOIN courses c ON c.id=e.course_id WHERE c.organization_id='org_tngo' AND c.status='published' AND c.id=? AND e.account_user_id=? AND e.status IN ('active','completed')",
    )
    .bind(courseId, userId)
    .first<{ enrollmentId: string; status: "active" | "completed" }>();
}
type LearnerLibraryRow = CourseCardRow & {
  enrollmentId: string;
  enrollmentStatus: "active" | "completed";
  enrolledAt: string;
  progressAvg: number | null;
};

const DEFAULT_LIBRARY_LIMIT = 24;
const MAX_LIBRARY_LIMIT = 50;

export async function d1LearnerLibrary(
  userId: string,
  options?: { cursor?: string | null; limit?: number },
): Promise<LearnerAcademyCourse[] & { nextCursor: string | null }> {
  const legacyScope = `academy-library:${userId}`;
  const scopeKey = `academy-page:${await accountSubjectScope(legacyScope)}`;
  const after = readPageCursor(
    options?.cursor,
    scopeKey,
    () => {
      throw new AcademyLearnerInputError("INVALID_CURSOR", "Refresh your course library.", 400);
    },
    legacyScope,
  );
  const rawLimit = options?.limit ?? DEFAULT_LIBRARY_LIMIT;
  const limit = Number.isSafeInteger(rawLimit)
    ? Math.max(1, Math.min(MAX_LIBRARY_LIMIT, rawLimit))
    : DEFAULT_LIBRARY_LIMIT;
  const rows = (
    await getD1()
      .prepare(
        `SELECT course.*, channel.name AS channelName,
          e.id AS enrollmentId, e.status AS enrollmentStatus, e.enrolled_at AS enrolledAt,
          COUNT(lesson.id) AS lessonCount,
          COALESCE(SUM(lesson.duration_seconds), 0) AS duration,
          COALESCE(AVG(COALESCE(progress.percent, 0)), 0) AS progressAvg
        FROM enrolments e
        JOIN courses course
          ON course.id = e.course_id
         AND course.organization_id = 'org_tngo'
         AND course.status = 'published'
        LEFT JOIN course_channels channel
          ON channel.id = course.channel_id
        LEFT JOIN lessons lesson
          ON lesson.course_id = course.id
         AND lesson.status = 'published'
        LEFT JOIN lesson_progress progress
          ON progress.lesson_id = lesson.id
         AND progress.enrolment_id = e.id
        WHERE e.account_user_id = ?
          AND e.status IN ('active', 'completed')
          AND (? IS NULL OR e.enrolled_at < ? OR (e.enrolled_at = ? AND e.id < ?))
        GROUP BY e.id
        ORDER BY e.enrolled_at DESC, e.id DESC
        LIMIT ?`,
      )
      .bind(
        userId,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[0] ?? null,
        after?.[1] ?? null,
        limit + 1,
      )
      .all<LearnerLibraryRow>()
  ).results;
  const page = cursorPage(rows, limit, scopeKey, (row) => [row.enrolledAt, row.enrollmentId]);
  const items = page.map((row) => ({
    ...card(row),
    enrollmentId: row.enrollmentId,
    enrollmentStatus: row.enrollmentStatus,
    progressPercent: Math.floor(row.progressAvg ?? 0),
    enrolledAt: row.enrolledAt,
  }));
  return Object.assign(items, { nextCursor: page.nextCursor });
}
export async function courseProgress(enrolmentId: string, courseId: string) {
  const row = await getD1()
    .prepare(
      "SELECT COALESCE(AVG(COALESCE(p.percent,0)),0) percent FROM lessons l LEFT JOIN lesson_progress p ON p.lesson_id=l.id AND p.enrolment_id=? WHERE l.course_id=? AND l.status='published'",
    )
    .bind(enrolmentId, courseId)
    .first<{ percent: number }>();
  return Math.floor(row?.percent ?? 0);
}
export async function d1LearnerCourse(courseId: string, userId: string) {
  const access = await d1CourseAccess(courseId, userId);
  if (!access) return null;
  const course = await getD1PublishedCourse(courseId, "id");
  if (!course) return null;
  const enrol = await getD1()
    .prepare(
      `SELECT e.*, cert.id AS certificateId FROM enrolments e
   LEFT JOIN certificates cert ON cert.enrolment_id=e.id AND e.status='completed'
   WHERE e.id=?`,
    )
    .bind(access.enrollmentId)
    .first<D1Enrolment & { certificateId: string | null }>();
  if (!enrol) return null;
  const progress = (
    await getD1()
      .prepare(
        "SELECT lesson_id,percent,version,completed_at FROM lesson_progress WHERE enrolment_id=?",
      )
      .bind(enrol.id)
      .all<{ lesson_id: string; percent: number; version: number; completed_at: string | null }>()
  ).results;
  return {
    course: {
      ...course,
      modules: course.modules.map((m) => ({
        ...m,
        lessons: m.lessons.map((l) => {
          const p = progress.find((p) => p.lesson_id === l.id);
          return {
            ...l,
            articleBody: null,
            playback: l.lessonType === "video" ? { status: "request_required" as const } : null,
            progress: {
              status:
                p?.percent === 100
                  ? ("completed" as const)
                  : p
                    ? ("in_progress" as const)
                    : ("not_started" as const),
              percent: p?.percent ?? 0,
              version: p?.version ?? 0,
              startedAt: null,
              completedAt: p?.completed_at ?? null,
            },
          };
        }),
      })),
    },
    enrollment: {
      id: enrol.id,
      certificateId: enrol.certificateId,
      status: access.status,
      progressPercent: await courseProgress(enrol.id, courseId),
      enrolledAt: enrol.enrolled_at,
      completedAt: enrol.completed_at,
      version: 1,
    },
    commerce: { configured: true, mode: "test", paidAccessAvailable: true },
  };
}
export async function authorizeD1Lesson(courseId: string, lessonId: string, userId: string) {
  const access = await d1CourseAccess(courseId, userId);
  if (!access) academyFailure();
  const lesson = await getD1()
    .prepare("SELECT * FROM lessons WHERE id=? AND course_id=? AND status='published'")
    .bind(lessonId, courseId)
    .first<D1Lesson>();
  if (!lesson) academyFailure();
  return { lesson: lesson!, enrollmentId: access!.enrollmentId };
}
export async function d1Certificates(userId: string) {
  return (
    await getD1()
      .prepare(
        "SELECT cert.id,c.title,cert.issued_at AS issuedAt FROM certificates cert JOIN enrolments e ON e.id=cert.enrolment_id JOIN courses c ON c.id=e.course_id WHERE e.account_user_id=? AND e.status='completed' AND c.organization_id='org_tngo' ORDER BY cert.issued_at DESC",
      )
      .bind(userId)
      .all<{ id: string; title: string; issuedAt: string }>()
  ).results;
}
