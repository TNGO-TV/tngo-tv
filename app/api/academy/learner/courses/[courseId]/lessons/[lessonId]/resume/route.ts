import { getAcademyLessonResume, saveAcademyLessonResume } from "../../../../../../../../../lib/server/academy-lesson-resume";
import {
  AcademyLearnerInputError,
  academyLearnerError,
  academyLearnerId,
  readAcademyLearnerJson,
  requireAcademyLearner,
} from "../../../../../../../../../lib/server/academy-learner";

type RouteContext = { params: Promise<{ courseId: string; lessonId: string }> };

export async function GET(request: Request, context: RouteContext) {
  return handle(request, context, false);
}

export async function PUT(request: Request, context: RouteContext) {
  return handle(request, context, true);
}

async function handle(request: Request, context: RouteContext, save: boolean) {
  const auth = await requireAcademyLearner(request, { sameOrigin: save });
  if (auth.response) return auth.response;
  try {
    const params = await context.params;
    const courseId = academyLearnerId(params.courseId);
    const lessonId = academyLearnerId(params.lessonId);
    if (!courseId || !lessonId) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "This lesson is not available.", 404);
    const resume = save
      ? await saveAcademyLessonResume(auth.principal, courseId, lessonId, await readAcademyLearnerJson<unknown>(request, 4096))
      : await getAcademyLessonResume(auth.principal, courseId, lessonId);
    return Response.json({ resume }, { headers: { "cache-control": "private, no-store" } });
  } catch (reason) {
    return academyLearnerError(reason);
  }
}
