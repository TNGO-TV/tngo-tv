import { getD1PublishedCourse } from "../../../../../lib/server/academy-d1";
import {
  academyLearnerError,
  academyLearnerCourseNotFound,
} from "../../../../../lib/server/academy-learner";
export async function GET(request: Request, context: { params: Promise<{ courseId: string }> }) {
  try {
    const c = await getD1PublishedCourse((await context.params).courseId, "id");
    return c
      ? Response.json({ course: c }, { headers: { "cache-control": "no-store" } })
      : academyLearnerCourseNotFound();
  } catch (e) {
    return academyLearnerError(e);
  }
}
