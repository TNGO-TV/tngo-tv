import { logError } from "../../../../../lib/server/log";
import { d1LearnerLibrary } from "../../../../../lib/server/academy-d1";
import {
  requireAcademyLearner,
  academyLearnerError,
  academyLearnerCourseNotFound,
} from "../../../../../lib/server/academy-learner";
export async function GET(request: Request) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) {
    auth.response.headers.set("cache-control", "private, no-store");
    return auth.response;
  }
  try {
    const params = new URL(request.url).searchParams;
    const rawLimit = params.get("limit");
    const limit = rawLimit && /^\d+$/.test(rawLimit) ? Number(rawLimit) : undefined;
    const courses = await d1LearnerLibrary(auth.principal.accountUserId, {
      cursor: params.get("cursor"),
      limit,
    });
    const result = { courses, nextCursor: courses.nextCursor };
    return result
      ? Response.json(result, { headers: { "cache-control": "private, no-store" } })
      : academyLearnerCourseNotFound();
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && e.name === "AbortError")
    )
      logError("academy.learner.courses-get", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}
