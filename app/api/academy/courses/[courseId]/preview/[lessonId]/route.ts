import { authorizeOdooPreview } from "../../../../../../../lib/server/odoo/preview";
import { odooLessonPlayback } from "../../../../../../../lib/server/odoo/playback";
import { academyLearnerError } from "../../../../../../../lib/server/academy-learner";
export async function GET(request: Request, { params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  try {
    const { courseId, lessonId } = await params;
    const access = await authorizeOdooPreview(request, courseId, lessonId);
    if (access.response) return access.response;
    return odooLessonPlayback(courseId, lessonId);
  } catch (error) { return academyLearnerError(error); }
}
