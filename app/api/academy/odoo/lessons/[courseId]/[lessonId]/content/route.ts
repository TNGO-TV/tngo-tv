import { requireAcademyLearner, academyLearnerError, readAcademyLearnerJson } from "../../../../../../../../lib/server/academy-learner";
import { lessonContent, submitQuiz } from "../../../../../../../../lib/server/odoo/lesson-content";
type Context = { params: Promise<{ courseId: string; lessonId: string }> };
async function handle(request: Request, context: Context, write: boolean) {
  const auth = await requireAcademyLearner(request, { sameOrigin: write });
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const result = write ? await submitQuiz(courseId, lessonId, auth.principal.actor, (await readAcademyLearnerJson<{ answers: unknown }>(request, 4096)).answers) : await lessonContent(courseId, lessonId, auth.principal.actor);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
export const GET = (request: Request, context: Context) => handle(request, context, false);
export const POST = (request: Request, context: Context) => handle(request, context, true);
