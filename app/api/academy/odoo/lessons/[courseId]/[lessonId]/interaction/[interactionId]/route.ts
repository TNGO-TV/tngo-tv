import { getD1 } from "../../../../../../../../../db";
import { requireAcademyLearner, academyLearnerError, AcademyLearnerInputError } from "../../../../../../../../../lib/server/academy-learner";
import { authorizeOdooLesson } from "../../../../../../../../../lib/server/odoo/lesson-tools";
import { muxSigningKey, signMuxPlaybackToken, muxSignedHlsUrl } from "../../../../../../../../../lib/server/mux-playback";
export async function GET(request: Request, { params }: { params: Promise<{ courseId: string; lessonId: string; interactionId: string }> }) {
  const auth = await requireAcademyLearner(request); if (auth.response) return auth.response;
  try {
    const { courseId, lessonId, interactionId } = await params;
    const { slideId } = await authorizeOdooLesson(courseId, lessonId, auth.principal.actor);
    const row = await getD1().prepare("SELECT payload_json AS payload FROM academy_odoo_interactions WHERE id=? AND odoo_slide_id=? AND kind='pip'").bind(interactionId, slideId).first<{ payload: string }>();
    const key = muxSigningKey();
    const id = row ? (JSON.parse(row.payload) as { playbackId?: unknown }).playbackId : null;
    if (!key || typeof id !== "string" || !/^[A-Za-z0-9]{10,80}$/.test(id)) throw new AcademyLearnerInputError("ACADEMY_VIDEO_UNAVAILABLE", "Video unavailable.", 404);
    return Response.json({ manifestUrl: muxSignedHlsUrl(id, await signMuxPlaybackToken(id, key)) }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
