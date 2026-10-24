import { odooLearnerCourse } from "../../../../../../lib/server/odoo/learning";
import { getD1 } from "../../../../../../db";
import { academyEnrollmentAccessPredicate } from "../../../../../../lib/server/academy-access";
import {
  academyLearnerCourseNotFound,
  academyLearnerError,
  academyLearnerId,
  requireAcademyLearner,
} from "../../../../../../lib/server/academy-learner";

type RouteContext = { params: Promise<{ courseId: string }> };

type LearnerCourseRow = {
  id: string;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  outcomesJson: string;
  audience: string;
  prerequisites: string;
  essentials: string;
  recommendedTools: string;
  level: string;
  durationSeconds: number;
  academyChannelName: string;
  academyChannelSlug: string;
  instructorName: string | null;
  enrollmentId: string;
  enrollmentStatus: "active" | "completed";
  enrolledAt: string;
  completedAt: string | null;
  enrollmentVersion: number;
  accessModel: "free" | "paid";
  priceMinor: number;
  currency: string;
};

type LearnerLessonRow = {
  moduleId: string;
  moduleTitle: string;
  moduleSummary: string;
  modulePosition: number;
  lessonId: string;
  lessonSlug: string;
  lessonTitle: string;
  lessonDescription: string;
  lessonType: string;
  articleBody: string | null;
  durationSeconds: number;
  lessonPosition: number;
  hasProtectedVideo: number | boolean;
  progressStatus: "in_progress" | "completed" | null;
  progressPercent: number | null;
  progressVersion: number | null;
  startedAt: string | null;
  lessonCompletedAt: string | null;
};

type LearnerModule = {
  id: string;
  title: string;
  summary: string;
  position: number;
  lessons: Array<{
    id: string;
    slug: string;
    title: string;
    description: string;
    lessonType: string;
    articleBody: string | null;
    durationMs: number;
    position: number;
    progress: {
      status: "not_started" | "in_progress" | "completed";
      percent: number;
      version: number;
      startedAt: string | null;
      completedAt: string | null;
    };
    playback: null | {
      status: "request_required";
    };
  }>;
};

export async function GET(request: Request, context: RouteContext) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;

  const { courseId: rawCourseId } = await context.params;
  const courseId = academyLearnerId(rawCourseId);
  if (!courseId) return academyLearnerCourseNotFound();

  try {
    if (courseId.startsWith("odoo_")) {
      const payload = await odooLearnerCourse(courseId, auth.principal.actor);
      return payload ? Response.json(payload, { headers: { "cache-control": "private, no-store" } }) : academyLearnerCourseNotFound();
    }
    const db = getD1();
    const course = await db
      .prepare(`
        SELECT course.programme_id AS id, programme.slug, programme.title,
               course.short_description AS shortDescription,
               course.description, course.outcomes_json AS outcomesJson,
               course.audience, course.prerequisites, course.essentials, course.recommended_tools AS recommendedTools, course.level,
               course.access_model AS accessModel,
               course.price_minor AS priceMinor, course.currency,
               course.duration_seconds AS durationSeconds,
               academy_channel.name AS academyChannelName,
               academy_channel.slug AS academyChannelSlug,
               profile.display_name AS instructorName,
               enrollment.id AS enrollmentId,
               enrollment.status AS enrollmentStatus,
               enrollment.enrolled_at AS enrolledAt,
               enrollment.completed_at AS completedAt,
               enrollment.version AS enrollmentVersion
        FROM academy_enrollments enrollment
        JOIN academy_courses course
          ON course.programme_id = enrollment.course_id
         AND course.organization_id = enrollment.organization_id
        JOIN programmes programme
          ON programme.id = course.programme_id
         AND programme.organization_id = course.organization_id
        JOIN channels academy_channel
          ON academy_channel.id = course.academy_channel_id
         AND academy_channel.organization_id = course.organization_id
        JOIN channels instructor
          ON instructor.id = course.instructor_channel_id
         AND instructor.organization_id = course.organization_id
        JOIN academy_instructor_profiles profile
          ON profile.channel_id = instructor.id
         AND profile.organization_id = instructor.organization_id
        WHERE enrollment.organization_id = 'org_tngo'
          AND enrollment.course_id = ?
          AND enrollment.account_user_id = ?
          AND enrollment.user_email = ?
          AND enrollment.status IN ('active', 'completed')
          AND course.status = 'published'
          AND course.published_at IS NOT NULL
          AND course.automatic_publish = 0
          AND course.automatic_syndication = 0
          AND ${academyEnrollmentAccessPredicate}
          AND programme.status = 'published'
          AND programme.rights_confirmed = 1
          AND instructor.channel_type = 'instructor'
          AND instructor.verification_status = 'verified'
          AND instructor.publishing_status = 'active'
          AND profile.verification_status = 'verified'
          AND profile.status = 'active'
        LIMIT 1
      `)
      .bind(courseId, auth.principal.accountUserId, auth.principal.actor)
      .first<LearnerCourseRow>();
    if (!course) return academyLearnerCourseNotFound();

    const lessonRows = await db
      .prepare(`
        SELECT module.id AS moduleId, module.title AS moduleTitle,
               module.description AS moduleSummary,
               module.sort_order AS modulePosition,
               lesson.episode_id AS lessonId, episode.slug AS lessonSlug,
               episode.title AS lessonTitle,
               lesson.description AS lessonDescription,
               lesson.lesson_type AS lessonType,
               CASE WHEN lesson.lesson_type = 'article'
                    THEN lesson.article_body ELSE NULL END AS articleBody,
               lesson.duration_seconds AS durationSeconds,
               lesson.sort_order AS lessonPosition,
               CASE WHEN lesson.video_asset_id IS NULL THEN 0 ELSE 1 END
                 AS hasProtectedVideo,
               progress.status AS progressStatus,
               progress.progress_percent AS progressPercent,
               progress.version AS progressVersion,
               progress.started_at AS startedAt,
               progress.completed_at AS lessonCompletedAt
        FROM academy_modules module
        JOIN academy_lessons lesson
          ON lesson.module_id = module.id
         AND lesson.organization_id = module.organization_id
         AND lesson.course_id = module.course_id
        JOIN episodes episode
          ON episode.id = lesson.episode_id
         AND episode.organization_id = lesson.organization_id
         AND episode.programme_id = lesson.course_id
        JOIN content_revisions revision
          ON revision.id = episode.published_revision_id
         AND revision.organization_id = episode.organization_id
         AND revision.subject_type = 'episode'
         AND revision.subject_id = episode.id
         AND revision.status = 'approved'
        LEFT JOIN academy_lesson_progress progress
          ON progress.organization_id = lesson.organization_id
         AND progress.enrollment_id = ?
         AND progress.lesson_episode_id = lesson.episode_id
        WHERE module.organization_id = 'org_tngo'
          AND module.course_id = ?
          AND module.status = 'published'
          AND lesson.status = 'published'
          AND episode.status = 'published'
        ORDER BY module.sort_order ASC, lesson.sort_order ASC
      `)
      .bind(course.enrollmentId, courseId)
      .all<LearnerLessonRow>();

    const modules = modulesFromRows(lessonRows.results);
    const lessons = modules.flatMap((moduleRecord) => moduleRecord.lessons);
    const progressPercent = lessons.length
      ? Math.round(
          lessons.reduce((total, lesson) => total + lesson.progress.percent, 0) /
            lessons.length,
        )
      : 0;

    return Response.json(
      {
        course: {
          id: course.id,
          slug: course.slug,
          title: course.title,
          shortDescription: course.shortDescription,
          description: course.description,
          outcomes: safeStringArray(course.outcomesJson),
          audience: course.audience,
          prerequisites: course.prerequisites,
          essentials: course.essentials, recommendedTools: course.recommendedTools,
          level: course.level,
          accessModel: course.accessModel,
          priceMinor: Number(course.priceMinor),
          currency: course.currency,
          estimatedDurationMinutes:
            Number(course.durationSeconds) > 0
              ? Math.ceil(Number(course.durationSeconds) / 60)
              : null,
          academyChannelName: course.academyChannelName,
          academyChannelSlug: course.academyChannelSlug,
          instructorName: course.instructorName,
          coverUrl: null,
          modules,
        },
        enrollment: {
          id: course.enrollmentId,
          status: course.enrollmentStatus,
          progressPercent,
          enrolledAt: course.enrolledAt,
          completedAt: course.completedAt,
          version: Number(course.enrollmentVersion),
        },
        commerce: {
          configured: course.accessModel === "paid",
          mode: course.accessModel === "paid" ? "test" : null,
          paidAccessAvailable: course.accessModel === "paid",
        },
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return academyLearnerError(reason);
  }
}

function modulesFromRows(rows: LearnerLessonRow[]) {
  const modules = new Map<string, LearnerModule>();
  for (const row of rows) {
    let moduleRecord = modules.get(row.moduleId);
    if (!moduleRecord) {
      moduleRecord = {
        id: row.moduleId,
        title: row.moduleTitle,
        summary: row.moduleSummary,
        position: Number(row.modulePosition),
        lessons: [],
      };
      modules.set(row.moduleId, moduleRecord);
    }
    const hasProtectedVideo = Boolean(row.hasProtectedVideo);
    moduleRecord.lessons.push({
      id: row.lessonId,
      slug: row.lessonSlug,
      title: row.lessonTitle,
      description: row.lessonDescription,
      lessonType: row.lessonType,
      articleBody: row.articleBody,
      durationMs: Number(row.durationSeconds) * 1_000,
      position: Number(row.lessonPosition),
      progress: {
        status: row.progressStatus ?? "not_started",
        percent: Number(row.progressPercent ?? 0),
        version: Number(row.progressVersion ?? 0),
        startedAt: row.startedAt,
        completedAt: row.lessonCompletedAt,
      },
      playback: hasProtectedVideo
        ? {
            status: "request_required",
          }
        : null,
    });
  }
  return [...modules.values()];
}

function safeStringArray(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean)
      .slice(0, 20);
  } catch {
    return [];
  }
}
