import { requireAcademyLearner } from "../../../../lib/server/academy-learner";
import { apiError } from "../../../../lib/server/request";
import {
  findInstructorApplication,
  InstructorApplicationError,
  submitInstructorOnboarding,
} from "../../../../lib/server/academy-instructor-applications";

export async function GET(request: Request) {
  const auth = await requireAcademyLearner(request);
  if (auth.response) return auth.response;
  try {
    const application = await findInstructorApplication(auth.principal.accountUserId, auth.principal.actor);
    return Response.json({ application: application ? { id: application.id, status: application.status, name: application.name, channels: JSON.parse(application.channelsJson) as string[] } : null }, { headers: { "cache-control": "no-store" } });
  } catch {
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
    if (error instanceof InstructorApplicationError) return Response.json({ error: "INVALID", field: error.field, message: error.message }, { status: 400, headers: { "cache-control": "no-store" } });
    return apiError("APPLICATION_UNAVAILABLE", "Try again.", 503);
  }
}
