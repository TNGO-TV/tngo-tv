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
    const result = { courses: await d1LearnerLibrary(auth.principal.accountUserId) };
    return result
      ? Response.json(result, { headers: { "cache-control": "private, no-store" } })
      : academyLearnerCourseNotFound();
  } catch (e) {
    return academyLearnerError(e);
  }
}
