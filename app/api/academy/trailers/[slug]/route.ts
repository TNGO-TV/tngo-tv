import { getPublishedAcademyCourse } from "../../../../../lib/server/academy-public";
import { academyPlaybackResponse } from "../../../../../lib/server/academy-playback";
import { apiError } from "../../../../../lib/server/request";
export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const course = await getPublishedAcademyCourse(slug);
  if (!course) return apiError("ACADEMY_COURSE_NOT_FOUND", "This course is not available.", 404);
  return academyPlaybackResponse(course.id, null);
}
