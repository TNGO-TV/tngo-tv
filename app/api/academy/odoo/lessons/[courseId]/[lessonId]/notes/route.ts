import { requireAcademyLearner, academyLearnerError, readAcademyLearnerJson } from "../../../../../../../../lib/server/academy-learner";
import { authorizeOdooLesson, lessonAnnotations, saveLessonAnnotation } from "../../../../../../../../lib/server/odoo/lesson-tools";
type Context = { params: Promise<{ courseId: string; lessonId: string }> };
async function handle(request: Request, context: Context, write: boolean) {
  const auth = await requireAcademyLearner(request, { sameOrigin: write });
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const { slideId } = await authorizeOdooLesson(courseId, lessonId, auth.principal.actor);
    const notes = write ? await saveLessonAnnotation(auth.principal.accountUserId, slideId, await readAcademyLearnerJson<Record<string, unknown>>(request, 16000)) : await lessonAnnotations(auth.principal.accountUserId, slideId);
    return Response.json({ notes }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
export const GET = (request: Request, context: Context) => handle(request, context, false);
export const POST = (request: Request, context: Context) => handle(request, context, true);
