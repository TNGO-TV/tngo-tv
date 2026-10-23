import { requireAcademyLearner, academyLearnerError, AcademyLearnerInputError } from "../../../../../../../../lib/server/academy-learner";
import { authorizeOdooLesson } from "../../../../../../../../lib/server/odoo/lesson-tools";
import { authorizedOdooLessonFile } from "../../../../../../../../lib/server/odoo/lesson-file";
export async function GET(request: Request, context: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const { slideId } = await authorizeOdooLesson(courseId, lessonId, auth.principal.actor);
    const resource = new URL(request.url).searchParams.get("resource");
    if (resource && !/^[1-9]\d*$/.test(resource)) throw new AcademyLearnerInputError("ACADEMY_RESOURCE_INVALID", "Invalid resource.", 400);
    return authorizedOdooLessonFile(slideId, resource);
  } catch (error) { return academyLearnerError(error); }
}
