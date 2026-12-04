import { d1MediaRevision } from "./academy-d1-resume";
import { muxSigningKey, signMuxPlaybackToken, muxSignedHlsUrl } from "./mux-playback";
import { academyFailure, type D1Lesson } from "./academy-d1";
export async function d1LessonPlayback(lesson: D1Lesson) {
  if (lesson.h5p_enabled) return academyFailure("Use the reviewed interactive lesson.", 409);
  const key = muxSigningKey();
  if (lesson.kind !== "video" || !lesson.mux_playback_id || !key)
    return academyFailure("Video unavailable.", 503);
  const token = await signMuxPlaybackToken(lesson.mux_playback_id, key);
  return Response.json(
    {
      mediaRevision: await d1MediaRevision(lesson),
      manifestUrl: muxSignedHlsUrl(lesson.mux_playback_id, token),
    },
    { headers: { "cache-control": "private, no-store", "referrer-policy": "no-referrer" } },
  );
}
