import { requireAcademyLearner } from "../../../../lib/server/academy-learner";
import { apiError } from "../../../../lib/server/request";
import {
  findInstructorApplication,
  InstructorApplicationError,
  submitInstructorOnboarding,
} from "../../../../lib/server/academy-instructor-applications";
import { OdooTestCopyError } from "../../../../lib/server/odoo";

export async function GET(request: Request) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const url = new URL(request.url);
    const leadToken = url.searchParams.get("leadToken") || request.headers.get("x-academy-lead-token");
    const application = await findInstructorApplication({
      accountUserId: auth.principal.accountUserId,
      email: auth.principal.actor,
      leadToken,
    });
    return Response.json(
      {
        application: application
          ? { id: application.id, leadId: application.leadId, status: application.status, stageName: application.stageName }
          : null,
      },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof InstructorApplicationError && error.field === "odoo") {
      return apiError("APPLICATION_UNAVAILABLE", error.message, 503);
    }
    if (error instanceof OdooTestCopyError) {
      return apiError("APPLICATION_UNAVAILABLE", "Instructor applications are temporarily unavailable.", 503);
    }
    return apiError("APPLICATION_UNAVAILABLE", "Try again.", 503);
  }
}

export async function POST(request: Request) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") throw new InstructorApplicationError("body", "Invalid request.");
    const result = await submitInstructorOnboarding(auth.principal.accountUserId, auth.principal.actor, body);
    return Response.json(result, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof InstructorApplicationError) {
      const status = error.field === "odoo" ? 503 : 400;
      return Response.json(
        { error: error.field === "odoo" ? "APPLICATION_UNAVAILABLE" : "INVALID", field: error.field, message: error.message },
        { status, headers: { "cache-control": "no-store" } },
      );
    }
    if (error instanceof OdooTestCopyError) {
      return apiError("APPLICATION_UNAVAILABLE", "Instructor applications are temporarily unavailable.", 503);
    }
    return apiError("APPLICATION_UNAVAILABLE", "Try again.", 503);
  }
}
