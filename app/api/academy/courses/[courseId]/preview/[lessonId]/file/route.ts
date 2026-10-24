import { authorizeOdooPreview } from "../../../../../../../../lib/server/odoo/preview";
import { authorizedOdooLessonFile } from "../../../../../../../../lib/server/odoo/lesson-file";
import { academyLearnerError } from "../../../../../../../../lib/server/academy-learner";
export async function GET(request: Request, { params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  try { const { courseId, lessonId } = await params; const access = await authorizeOdooPreview(request, courseId, lessonId); if (access.response) return access.response;
    return authorizedOdooLessonFile(access.slideId!, new URL(request.url).searchParams.get("resource"));
  } catch (error) { return academyLearnerError(error); }
}
