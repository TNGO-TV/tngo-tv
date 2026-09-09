import { getPublishedAcademyCourse } from "../../../../../lib/server/academy-public";
import { courseCoverResponse } from "../../../../../lib/server/academy-covers";
import { apiError } from "../../../../../lib/server/request";
export async function GET(_request:Request, context:{params:Promise<{slug:string}>}) {
  const { slug } = await context.params;
  const course = await getPublishedAcademyCourse(slug);
  if (!course) return apiError("COURSE_NOT_FOUND","This course is not available.",404);
  return courseCoverResponse(course.id,true);
}
