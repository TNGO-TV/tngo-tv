import { requireAcademyLearner, academyLearnerError, readAcademyLearnerJson } from "../../../../../../../../lib/server/academy-learner";
import { lessonForum } from "../../../../../../../../lib/server/odoo/forum";
type Context = { params: Promise<{ courseId: string; lessonId: string }> };
async function handle(request: Request, context: Context, write: boolean) {
  const auth = await requireAcademyLearner(request, { sameOrigin: write });
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const result = await lessonForum(courseId, lessonId, auth.principal.actor, write ? await readAcademyLearnerJson(request, 16000) : undefined);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
export const GET = (request: Request, context: Context) => handle(request, context, false);
export const POST = (request: Request, context: Context) => handle(request, context, true);
