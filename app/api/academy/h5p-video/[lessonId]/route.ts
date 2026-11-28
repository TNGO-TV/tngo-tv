import { logError } from "../../../../../lib/server/log";
import { env } from "cloudflare:workers";
import { getD1 } from "../../../../../db";
import { requireAcademyStudio } from "../../../../../lib/server/academy-studio";
import { studioScope } from "../../../../../lib/server/academy-d1-studio";
import {
  requireAcademyLearner,
  academyLearnerError,
} from "../../../../../lib/server/academy-learner";
import { learnerH5pSnapshot } from "../../../../../lib/server/academy-h5p-learner";
import {
  muxSigningKey,
  signMuxPlaybackToken,
  muxSignedHlsUrl,
} from "../../../../../lib/server/mux-playback";
export async function GET(request: Request, context: { params: Promise<{ lessonId: string }> }) {
  try {
    const { lessonId } = await context.params;
    const lesson = await getD1()
      .prepare(
        "SELECT course_id,mux_playback_id FROM lessons WHERE id=? AND kind='video' AND status<>'archived'",
      )
      .bind(lessonId)
      .first<{ course_id: string; mux_playback_id: string | null }>();
    if (!lesson) return new Response(null, { status: 404 });
    let playback: string | null = null;
    const studio = await requireAcademyStudio(request);
    if (studio.principal) {
      // A studio role alone never grants another instructor's course.
      try {
        await studioScope(studio.principal, lesson.course_id);
        playback = lesson.mux_playback_id;
      } catch {
        /* Try learner entitlement below. */
      }
    }
    if (!playback) {
      const learner = await requireAcademyLearner(request);
      if (learner.response) return learner.response;
      const { snapshot } = await learnerH5pSnapshot(
        env.BUCKET,
        lesson.course_id,
        lessonId,
        learner.principal.accountUserId,
      );
      playback = snapshot.video?.playbackId ?? null;
    }
    const key = muxSigningKey();
    if (!key || !playback) return new Response(null, { status: 503 });
    return new Response(null, {
      status: 302,
      headers: {
        location: muxSignedHlsUrl(playback, await signMuxPlaybackToken(playback, key)),
        "cache-control": "private, no-store",
        "referrer-policy": "no-referrer",
      },
    });
  } catch (error) {
    const failureResponse = academyLearnerError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.h5p-video.get", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
