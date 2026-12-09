import { logError } from "../../../../../lib/server/log";
import { getD1 } from "../../../../../db";
import { ACADEMY_LESSON_TYPES, academyText, isOneOf } from "../../../../../lib/domain/academy";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyCourse,
} from "../../../../../lib/server/academy-studio";
import { wroteRow } from "../../../../../lib/server/d1-changes";

type Context = { params: Promise<{ lessonId: string }> };
type Input = {
  expectedVersion?: unknown;
  expectedCourseVersion?: unknown;
  title?: unknown;
  description?: unknown;
  lessonType?: unknown;
  articleBody?: unknown;
  durationMinutes?: unknown;
  previewAvailable?: unknown;
  status?: unknown;
};

export async function PATCH(request: Request, context: Context) {
  const { lessonId } = await context.params;
  const row = await getD1()
    .prepare(
      `SELECT course_id AS courseId FROM academy_lessons WHERE organization_id='org_tngo' AND episode_id=? LIMIT 1`,
    )
    .bind(lessonId)
    .first<{ courseId: string }>();
  const auth = await requireAcademyCourse(request, row?.courseId ?? "missing", "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;
  try {
    const input = await readAcademyStudioJson<Input>(request);
    const expectedVersion = Number(input.expectedVersion);
    const expectedCourseVersion = Number(input.expectedCourseVersion);
    if (
      !Number.isSafeInteger(expectedVersion) ||
      !Number.isSafeInteger(expectedCourseVersion) ||
      expectedCourseVersion !== auth.course.version ||
      auth.course.status !== "draft"
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "Refresh the draft before changing this lesson.",
        409,
      );
    }
    const current = await getD1()
      .prepare(
        `
      SELECT lesson.version, lesson.video_asset_id AS videoAssetId,
             episode.title, lesson.description, lesson.lesson_type AS lessonType,
             lesson.article_body AS articleBody, lesson.duration_seconds AS durationSeconds,
             lesson.preview_available AS previewAvailable, lesson.status
      FROM academy_lessons lesson JOIN episodes episode ON episode.id=lesson.episode_id
      WHERE lesson.organization_id='org_tngo' AND lesson.episode_id=? AND lesson.course_id=? LIMIT 1
    `,
      )
      .bind(lessonId, auth.course.programmeId)
      .first<{
        version: number;
        videoAssetId: string | null;
        title: string;
        description: string;
        lessonType: string;
        articleBody: string | null;
        durationSeconds: number;
        previewAvailable: number | boolean;
        status: string;
      }>();
    if (!current || current.version !== expectedVersion)
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_VERSION_CONFLICT",
        "This lesson changed. Refresh before saving again.",
        409,
      );
    const title = academyText(input.title ?? current.title, 140);
    const description = academyText(input.description ?? current.description, 1200);
    const lessonType = input.lessonType ?? current.lessonType;
    const articleBody = academyText(input.articleBody ?? current.articleBody ?? "", 20000) || null;
    const minutes =
      input.durationMinutes == null
        ? Math.ceil(current.durationSeconds / 60)
        : Number(input.durationMinutes);
    const previewAvailable =
      input.previewAvailable == null
        ? Boolean(current.previewAvailable)
        : input.previewAvailable === true;
    const status = input.status === "ready" ? "ready" : "draft";
    if (title.length < 2 || !isOneOf(lessonType, ACADEMY_LESSON_TYPES))
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_INVALID",
        "Enter a title and supported lesson format.",
      );
    if (!Number.isSafeInteger(minutes) || minutes < 0 || minutes > 600)
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_DURATION_INVALID",
        "Enter a realistic lesson duration.",
      );
    if (status === "ready" && lessonType === "article" && !articleBody)
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_CONTENT_REQUIRED",
        "Add the article content before marking this lesson ready.",
        409,
      );
    if (status === "ready" && lessonType === "video" && !current.videoAssetId)
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_VIDEO_REQUIRED",
        "Attach a protected Academy video before marking this lesson ready.",
        409,
      );
    const mutationId = `academy_mutation_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const results = await getD1().batch([
      getD1()
        .prepare(
          `UPDATE academy_courses SET updated_by=?,updated_at=?,last_mutation_id=?,version=version+1 WHERE organization_id='org_tngo' AND programme_id=? AND status='draft' AND version=? AND EXISTS (SELECT 1 FROM academy_lessons WHERE organization_id='org_tngo' AND episode_id=? AND course_id=academy_courses.programme_id AND version=?)`,
        )
        .bind(
          auth.principal.actor,
          now,
          mutationId,
          auth.course.programmeId,
          expectedCourseVersion,
          lessonId,
          expectedVersion,
        ),
      getD1()
        .prepare(
          `UPDATE academy_lessons SET description=?,lesson_type=?,article_body=?,duration_seconds=?,preview_available=?,status=?,updated_by=?,updated_at=?,version=version+1 WHERE organization_id='org_tngo' AND episode_id=? AND course_id=? AND version=? AND EXISTS (SELECT 1 FROM academy_courses WHERE programme_id=? AND version=? AND last_mutation_id=?)`,
        )
        .bind(
          description,
          lessonType,
          articleBody,
          minutes * 60,
          previewAvailable ? 1 : 0,
          status,
          auth.principal.actor,
          now,
          lessonId,
          auth.course.programmeId,
          expectedVersion,
          auth.course.programmeId,
          expectedCourseVersion + 1,
          mutationId,
        ),
      getD1()
        .prepare(
          `UPDATE episodes SET title=?,status=?,updated_at=?,version=version+1 WHERE organization_id='org_tngo' AND id=? AND programme_id=? AND EXISTS (SELECT 1 FROM academy_lessons WHERE episode_id=episodes.id AND version=?) AND EXISTS (SELECT 1 FROM academy_courses WHERE programme_id=? AND last_mutation_id=?)`,
        )
        .bind(
          title,
          status,
          now,
          lessonId,
          auth.course.programmeId,
          expectedVersion + 1,
          auth.course.programmeId,
          mutationId,
        ),
    ]);
    if (results.some((result) => !wroteRow(result)))
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_VERSION_CONFLICT",
        "This lesson changed. Refresh before saving again.",
        409,
      );
    return Response.json(
      {
        lesson: { id: lessonId, status, version: expectedVersion + 1 },
        courseVersion: expectedCourseVersion + 1,
      },
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    const failureResponse = academyStudioError(reason);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(reason instanceof Error && reason.name === "AbortError")
    )
      logError("academy.lessons.patch", reason, { request, status: failureResponse.status });
    return failureResponse;
  }
}
