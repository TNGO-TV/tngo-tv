import { logError } from "../../../../../../lib/server/log";
import { d1LearnerCourse } from "../../../../../../lib/server/academy-d1";
import {
  requireAcademyLearner,
  academyLearnerError,
  academyLearnerCourseNotFound,
} from "../../../../../../lib/server/academy-learner";
export async function GET(request: Request, context: { params: Promise<{ courseId: string }> }) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const result = await d1LearnerCourse(
      (await context.params).courseId,
      auth.principal.accountUserId,
    );
    return result
      ? Response.json(result, { headers: { "cache-control": "private, no-store" } })
      : academyLearnerCourseNotFound();
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.learner.courses-get", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}
