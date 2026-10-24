import { getOdooPublishedCourseWithMux } from "./catalogue";
import { muxSigningKey, signMuxPlaybackToken, muxSignedHlsUrl } from "../mux-playback";
import { apiError } from "../request";

/** Call only after a preview or current enrolment check. Never expose the asset ID. */
export async function odooLessonPlayback(courseId: string, lessonId: string) {
  const course = await getOdooPublishedCourseWithMux(courseId, "id");
  const lesson = course?.modules.flatMap((module) => module.lessons).find((item) => item.id === lessonId);
  const key = muxSigningKey();
  if (!lesson?.muxPlaybackId || lesson.lessonType !== "video" || !key) return apiError("ACADEMY_VIDEO_UNAVAILABLE", "This video is not available.", 503);
  const token = await signMuxPlaybackToken(lesson.muxPlaybackId, key);
  return Response.json({ manifestUrl: muxSignedHlsUrl(lesson.muxPlaybackId, token) }, { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } });
}
