import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { requireStudioOwner } from "../../../../lib/server/studio";
import {
  readAcademyLearnerJson,
  academyLearnerError,
} from "../../../../lib/server/academy-learner";
import { notifyAcademyLead } from "../../../../lib/server/academy-d1-leads";
export async function GET(request: Request) {
  const auth = await requireStudioOwner(request);
  if (auth.response) return auth.response;
  const leads = await getD1()
    .prepare(
      "SELECT id,email,kind,message,status,email_status,created_at FROM course_leads WHERE organization_id='org_tngo' ORDER BY created_at DESC LIMIT 500",
    )
    .all();
  return Response.json(
    { leads: leads.results },
    { headers: { "cache-control": "private, no-store" } },
  );
}
export async function POST(request: Request) {
  const auth = await requireStudioOwner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readAcademyLearnerJson<{ id: string; action: string; status?: string }>(
      request,
      4096,
    );
    const exists = await getD1()
      .prepare("SELECT id FROM course_leads WHERE id=? AND organization_id='org_tngo'")
      .bind(body.id)
      .first();
    if (!exists) return Response.json({ message: "Lead unavailable." }, { status: 404 });
    if (body.action === "retry-email") await notifyAcademyLead(body.id);
    else if (["new", "seen", "closed"].includes(body.status ?? ""))
      await getD1()
        .prepare("UPDATE course_leads SET status=? WHERE id=? AND organization_id='org_tngo'")
        .bind(body.status, body.id)
        .run();
    else return Response.json({ message: "Invalid change." }, { status: 400 });
    return Response.json({ saved: true }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("studio.leads.post", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}
