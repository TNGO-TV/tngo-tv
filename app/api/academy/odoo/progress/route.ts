import { AcademyLearnerInputError, academyLearnerError, requireAcademyLearner, readAcademyLearnerJson } from "../../../../../lib/server/academy-learner";
import { completeOdooLearnerLesson } from "../../../../../lib/server/odoo/learning";

export async function POST(request: Request) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readAcademyLearnerJson(request, 4096) as { courseId?: unknown; lessonId?: unknown };
    if (typeof body.courseId !== "string" || typeof body.lessonId !== "string" ||
        !await completeOdooLearnerLesson(body.courseId, body.lessonId, auth.principal.actor)) {
      throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
    }
    return Response.json({ ok: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
