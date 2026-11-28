import { logError } from "../../../../../../../../../lib/server/log";
import { authorizeD1Lesson } from "../../../../../../../../../lib/server/academy-d1";
import { d1LessonPlayback } from "../../../../../../../../../lib/server/academy-d1-playback";
import {
  requireAcademyLearner,
  academyLearnerError,
} from "../../../../../../../../../lib/server/academy-learner";
export async function GET(
  request: Request,
  context: { params: Promise<{ courseId: string; lessonId: string }> },
) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const { lesson } = await authorizeD1Lesson(courseId, lessonId, auth.principal.accountUserId);
    return d1LessonPlayback(lesson);
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.learner-courses-lessons.playback-get", e, {
        request,
        status: failureResponse.status,
      });
    return failureResponse;
  }
}
