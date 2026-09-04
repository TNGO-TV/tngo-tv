import { getD1 } from "../../../../../../db";
import {
  academySlug,
  academyText,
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
  title?: unknown;
  summary?: unknown;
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
    const title = academyText(input.title, 140);
    const description = academyText(input.summary, 600);
    const slug = academySlug(title);
    const expected = Number(input.expectedCourseVersion);
    if (title.length < 2 || !slug) {
      throw new AcademyStudioInputError(
        "ACADEMY_MODULE_TITLE_REQUIRED",
        "Enter a module title.",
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

    const hash = await sha256Hex(JSON.stringify({ courseId, title, description }));
    const db = getD1();
    const existing = await db
      .prepare(
        `SELECT id,create_request_sha256 AS requestHash
         FROM academy_modules
         WHERE organization_id='org_tngo' AND created_by=? AND create_idempotency_key=?
         LIMIT 1`,
      )
      .bind(auth.principal.actor, key)
      .first<{ id: string; requestHash: string }>();
    if (existing) {
      if (existing.requestHash !== hash) {
        throw new AcademyStudioInputError(
          "ACADEMY_IDEMPOTENCY_CONFLICT",
          "That retry key belongs to another module.",
          409,
        );
      }
      return Response.json(
        { module: { id: existing.id }, replayed: true },
        { headers: { "cache-control": "private, no-store" } },
      );
    }

    const id = `academy_module_${crypto.randomUUID()}`;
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
          `INSERT INTO academy_modules
             (id,organization_id,course_id,slug,title,description,sort_order,status,
              create_idempotency_key,create_request_sha256,created_by,updated_by,version,
              created_at,updated_at)
           SELECT ?,'org_tngo',?,?,?,?,
                  COALESCE((SELECT MAX(sort_order)+10 FROM academy_modules WHERE course_id=?),10),
                  'draft',?,?,?,?,1,?,?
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
          description,
          courseId,
          key,
          hash,
          auth.principal.actor,
          auth.principal.actor,
          now,
          now,
          courseId,
          expected + 1,
          mutationId,
        ),
    ]);
    if (
      Number(results[0]?.meta.changes ?? 0) !== 1 ||
      Number(results[1]?.meta.changes ?? 0) !== 1
    ) {
      throw new AcademyStudioInputError(
        "ACADEMY_COURSE_VERSION_CONFLICT",
        "Refresh the draft before adding the module.",
        409,
      );
    }
    return Response.json(
      { module: { id, title, version: 1 } },
      { status: 201, headers: { "cache-control": "private, no-store" } },
    );
  } catch (reason) {
    return academyStudioError(reason);
  }
}
