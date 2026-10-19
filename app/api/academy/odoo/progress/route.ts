import {
  AcademyLearnerInputError,
  academyLearnerError,
  requireAcademyLearner,
} from "../../../../../lib/server/academy-learner";
import { requestId } from "../../../../../lib/server/request";
import {
  findOrCreatePartner,
  markSlideCompleted,
  odooTestCopyConfigured,
  parseOdooCourseId,
} from "../../../../../lib/server/academy-odoo";

/** Marks an Odoo lesson complete for the signed-in learner (test-copy only). */
export async function POST(request: Request) {
  if (!odooTestCopyConfigured()) {
    return academyLearnerError(
      new AcademyLearnerInputError("ACADEMY_ODOO_UNAVAILABLE", "Progress is unavailable.", 503),
    );
  }
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  const body = (await request.json().catch(() => null)) as
    | { courseId?: string; lessonId?: string }
    | null;
  const channelId = body?.courseId ? parseOdooCourseId(body.courseId) : null;
  const slideMatch = typeof body?.lessonId === "string" ? /^odoo_slide_(\d+)$/.exec(body.lessonId) : null;
  const slideId = slideMatch ? Number(slideMatch[1]) : null;
  if (channelId == null || slideId == null) {
    return academyLearnerError(
      new AcademyLearnerInputError("ACADEMY_PROGRESS_INVALID", "Invalid lesson.", 400),
    );
  }
  try {
    const partnerId = await findOrCreatePartner({
      email: auth.principal.actor,
      name: auth.principal.actor,
      clerkUserId: auth.principal.accountUserId,
    });
    await markSlideCompleted(partnerId, slideId, channelId);
    return Response.json(
      { ok: true, courseId: body!.courseId, lessonId: body!.lessonId },
      { status: 200, headers: { "cache-control": "no-store", "x-request-id": requestId(request) } },
    );
  } catch {
    return academyLearnerError(
      new AcademyLearnerInputError("ACADEMY_PROGRESS_UNAVAILABLE", "Progress could not be saved.", 503),
    );
  }
}
