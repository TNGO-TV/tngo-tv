import { authorizeD1Preview } from "../../../../../../../lib/server/academy-d1-preview";
import { d1LessonPlayback } from "../../../../../../../lib/server/academy-d1-playback";
import { academyLearnerError } from "../../../../../../../lib/server/academy-learner";
export async function GET(
  request: Request,
  context: { params: Promise<{ courseId: string; lessonId: string }> },
) {
  try {
    const { courseId, lessonId } = await context.params;
    const access = await authorizeD1Preview(request, courseId, lessonId);
    if (access.response) return access.response;
    return d1LessonPlayback(access.raw);
  } catch (e) {
    return academyLearnerError(e);
  }
}
