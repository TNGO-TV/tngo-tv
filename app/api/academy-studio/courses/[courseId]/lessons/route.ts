import { getD1 } from "../../../../../../db";
import {
  ACADEMY_LESSON_TYPES,
  academySlug,
  academyText,
  isOneOf,
  validAcademyIdempotencyKey,
} from "../../../../../../lib/domain/academy";
import {
  AcademyStudioInputError,
  academyStudioError,
  readAcademyStudioJson,
  requireAcademyCourse,
} from "../../../../../../lib/server/academy-studio";
import { sha256Hex } from "../../../../../../lib/server/crypto";
import { apiError } from "../../../../../../lib/server/request";

type Context = { params: Promise<{ courseId: string }> };
type Input = {
  moduleId?: unknown;
  title?: unknown;
  description?: unknown;
  lessonType?: unknown;
  articleBody?: unknown;
  durationMinutes?: unknown;
  previewAvailable?: unknown;
  expectedCourseVersion?: unknown;
};

export async function POST(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request, courseId, "brand_editor", {
    sameOrigin: true,
  });
  if (auth.response) return auth.response;

  const key = request.headers.get("idempotency-key")?.trim() ?? "";
  if (!validAcademyIdempotencyKey(key)) {
    return apiError(
      "ACADEMY_IDEMPOTENCY_KEY_REQUIRED",
      "A valid retry key is required.",
    );
  }

  try {
    const input = await readAcademyStudioJson<Input>(request);
    const moduleId = academyText(input.moduleId, 200);
    const title = academyText(input.title, 140);
    const description = academyText(input.description, 1200);
    const articleBody = academyText(input.articleBody, 20000) || null;
    const slug = academySlug(title);
    const type = input.lessonType;
    const durationMinutes = input.durationMinutes == null ? 0 : Number(input.durationMinutes);
    const expected = Number(input.expectedCourseVersion);
    const preview = input.previewAvailable === true;
    if (!moduleId || title.length < 2 || !slug) {
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_TITLE_REQUIRED",
        "Choose a module and enter a lesson title.",
      );
    }
    if (!isOneOf(type, ACADEMY_LESSON_TYPES)) {
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_TYPE_INVALID",
        "Choose a supported lesson format.",
      );
    }
    if (
      !Number.isSafeInteger(durationMinutes) ||
      durationMinutes < 0 ||
      durationMinutes > 600
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_LESSON_DURATION_INVALID",
        "Enter a realistic lesson duration.",
      );
    }
    if (
      !Number.isSafeInteger(expected) ||
      expected !== auth.course.version ||
      auth.course.status !== "draft"
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "Refresh the draft before changing its curriculum.",
        409,
      );
    }

    const db = getD1();
    const moduleRecord = await db
      .prepare(
        `SELECT id FROM academy_modules
         WHERE id=? AND organization_id='org_tngo' AND course_id=? AND status='draft'
         LIMIT 1`,
      )
      .bind(moduleId, courseId)
      .first();
    if (!moduleRecord) {
      throw new AcademyStudioInputError(
        "ACADEMY_MODULE_NOT_FOUND",
        "Choose a module in this course.",
        404,
      );
    }

    const hash = await sha256Hex(
      JSON.stringify({
        courseId,
        moduleId,
        title,
        description,
        articleBody,
        type,
        durationMinutes,
        preview,
      }),
    );
    const existing = await db
      .prepare(
        `SELECT episode_id AS id,create_request_sha256 AS requestHash
         FROM academy_lessons
         WHERE organization_id='org_tngo' AND created_by=? AND create_idempotency_key=?
         LIMIT 1`,
      )
      .bind(auth.principal.actor, key)
      .first<{ id: string; requestHash: string }>();
    if (existing) {
      if (existing.requestHash !== hash) {
        throw new AcademyStudioInputError(
          "ACADEMY_IDEMPOTENCY_CONFLICT",
          "That retry key belongs to another lesson.",
          409,
        );
      }
      return Response.json(
        { lesson: { id: existing.id }, replayed: true },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    const id = `episode_academy_${crypto.randomUUID()}`;
    const mutationId = `academy_mutation_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const results = await db.batch([
      db
        .prepare(
          `UPDATE academy_courses
           SET updated_by=?,updated_at=?,last_mutation_id=?,version=version+1
           WHERE organization_id='org_tngo' AND programme_id=? AND status='draft' AND version=?`,
        )
        .bind(auth.principal.actor, now, mutationId, courseId, expected),
      db
        .prepare(
          `INSERT INTO episodes
             (id,organization_id,programme_id,slug,title,status,version,created_by,created_at,updated_at)
           SELECT ?,'org_tngo',?,?,?,'draft',1,?,?,?
           WHERE EXISTS (
             SELECT 1 FROM academy_courses
             WHERE programme_id=? AND version=? AND last_mutation_id=?
           )`,
        )
        .bind(
          id,
          courseId,
          slug,
          title,
          auth.principal.actor,
          now,
          now,
          courseId,
          expected + 1,
          mutationId,
        ),
      db
        .prepare(
          `INSERT INTO academy_lessons
             (episode_id,organization_id,course_id,module_id,short_description,description,
              lesson_type,article_body,video_asset_id,duration_seconds,preview_available,status,
              sort_order,create_idempotency_key,create_request_sha256,created_by,updated_by,version,
              created_at,updated_at)
           SELECT ?,'org_tngo',?,?,?,?,?,?,NULL,?,?,'draft',
                  COALESCE((SELECT MAX(sort_order)+10 FROM academy_lessons WHERE module_id=?),10),
                  ?,?,?,?,1,?,?
           WHERE EXISTS (
             SELECT 1 FROM episodes
             WHERE id=? AND programme_id=?
           )`,
        )
        .bind(
          id,
          courseId,
          moduleId,
          description.slice(0, 240),
          description,
          type,
          articleBody,
          durationMinutes * 60,
          preview ? 1 : 0,
          moduleId,
          key,
          hash,
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
          id,
          courseId,
        ),
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1 ||
      Number(results[2]?.meta.changes ?? 0) !== 1
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "Refresh the draft before adding the lesson.",
        409,
      );
    }
    return Response.json(
      { lesson: { id, title, status: "draft", version: 1 } },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return academyStudioError(reason);
  }
}
