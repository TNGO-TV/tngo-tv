import { odooLessonPlayback } from "../../../../../../../../../lib/server/odoo/playback";
import { GET as getLearnerCourse } from "../../../route";
import { academyPlaybackResponse } from "../../../../../../../../../lib/server/academy-playback";
import { apiError } from "../../../../../../../../../lib/server/request";
type Context = { params: Promise<{ courseId:string; lessonId:string }> };
export async function GET(request: Request, context: Context) {
  const { courseId,lessonId } = await context.params;
  // Reuse the complete current enrollment, publication, instructor and revision
  // gate. A guessed lesson ID must never bypass the enrolled-course boundary.
  const access = await getLearnerCourse(request,{ params:Promise.resolve({ courseId }) });
  if (!access.ok) return access;
  const payload = await access.json() as { course:{ modules:Array<{ lessons:Array<{id:string;lessonType:string}> }> } };
  if (!payload.course.modules.some((module) => module.lessons.some((lesson) => lesson.id === lessonId && lesson.lessonType === "video"))) return apiError("ACADEMY_LESSON_NOT_FOUND","This lesson is not available.",404);
  if (courseId.startsWith("odoo_")) return odooLessonPlayback(courseId, lessonId);
  return academyPlaybackResponse(courseId,lessonId);
}
