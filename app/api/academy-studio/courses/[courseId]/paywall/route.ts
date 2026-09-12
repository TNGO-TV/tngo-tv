import { getD1 } from "../../../../../../db";
import { AcademyStudioInputError, academyStudioError, readAcademyStudioJson, requireAcademyOwner } from "../../../../../../lib/server/academy-studio";
import { requestId } from "../../../../../../lib/server/request";

type Context = { params: Promise<{ courseId: string }> };
export async function PATCH(request: Request, context: Context) {
  const auth = await requireAcademyOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const { courseId } = await context.params;
    const input = await readAcademyStudioJson<Record<string, unknown>>(request, 4096);
    if (typeof input.enabled !== "boolean" || !Number.isSafeInteger(input.expectedVersion) || Number(input.expectedVersion) < 1) {
      throw new AcademyStudioInputError("PAYWALL_INPUT_INVALID", "Choose paywall on or off and refresh the class before saving.", 400);
    }
    const db = getD1();
    const course = await db.prepare(`SELECT paywall_enabled AS enabled, version, access_model AS accessModel, status FROM academy_courses WHERE organization_id='org_tngo' AND programme_id=?`).bind(courseId).first<{ enabled: number; version: number; accessModel: string; status: string }>();
    if (!course) throw new AcademyStudioInputError("COURSE_NOT_FOUND", "The class was not found.", 404);
    if (course.version !== input.expectedVersion || course.status === "archived" || course.accessModel !== "paid") {
      throw new AcademyStudioInputError("PAYWALL_CONFLICT", "Refresh the class. Paywall controls require a paid class that is not archived.", 409);
    }
    if (Boolean(course.enabled) === input.enabled) return Response.json({ enabled: input.enabled, version: course.version }, { headers: { "cache-control": "private, no-store" } });
    const id = `audit_paywall_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    // Audit from the expected row first. The guarded update and audit commit or roll back together.
    const results = await db.batch([
      db.prepare(`INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,'org_tngo',?,'academy.paywall.changed','academy_course',?,?,?,? FROM academy_courses
        WHERE organization_id='org_tngo' AND programme_id=? AND version=? AND status<>'archived' AND access_model='paid'`)
        .bind(id,auth.actor,courseId,requestId(request),JSON.stringify({ enabled: input.enabled, previousEnabled: Boolean(course.enabled), version: course.version + 1 }),now,courseId,course.version),
      db.prepare(`UPDATE academy_courses SET paywall_enabled=?,updated_by=?,updated_at=?,version=version+1
        WHERE organization_id='org_tngo' AND programme_id=? AND version=? AND status<>'archived' AND access_model='paid'`)
        .bind(input.enabled ? 1 : 0,auth.actor,now,courseId,course.version),
    ]);
    if (results.some(r => Number(r.meta.changes) !== 1)) throw new AcademyStudioInputError("PAYWALL_CONFLICT", "The class changed. Refresh and try again.", 409);
    return Response.json({ enabled: input.enabled, version: course.version + 1 }, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyStudioError(error); }
}
