import { requireAcademyLearner, academyLearnerError, AcademyLearnerInputError } from "../../../../../../../../lib/server/academy-learner";
import { authorizeOdooLesson } from "../../../../../../../../lib/server/odoo/lesson-tools";
import { learnerPartner } from "../../../../../../../../lib/server/odoo/learning";
import { odooTestCopy } from "../../../../../../../../lib/server/odoo-test-copy";
export async function POST(request: Request, context: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const { courseId, lessonId } = await context.params;
    const { slideId } = await authorizeOdooLesson(courseId, lessonId, auth.principal.actor);
    const partnerId = await learnerPartner(auth.principal.actor);
    if (!partnerId) throw new AcademyLearnerInputError("ACADEMY_LESSON_NOT_FOUND", "Lesson unavailable.", 404);
    const existing = await odooTestCopy<Array<{ id: number }>>("slide.slide.partner", "search_read", { domain: [["slide_id", "=", slideId], ["partner_id", "=", partnerId]], fields: ["id"], limit: 1 });
    if (!existing.length) await odooTestCopy("slide.slide.partner", "create", { vals_list: [{ slide_id: slideId, partner_id: partnerId, channel_id: Number(courseId.replace("odoo_", "")), completed: false }] });
    return Response.json({ viewed: true }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
