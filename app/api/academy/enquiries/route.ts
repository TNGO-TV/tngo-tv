import { logError } from "../../../../lib/server/log";
import {
  requireAcademyLearner,
  readAcademyLearnerJson,
  academyLearnerError,
} from "../../../../lib/server/academy-learner";
import { createD1Lead, academyLeadRateLimit } from "../../../../lib/server/academy-d1-leads";
export async function POST(request: Request) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    await academyLeadRateLimit(auth.principal.accountUserId);
    const body = await readAcademyLearnerJson<{ courseId?: string; message: string }>(
      request,
      12000,
    );
    return Response.json(
      await createD1Lead({
        ...body,
        accountUserId: auth.principal.accountUserId,
        email: auth.principal.actor,
        kind: "enquiry",
      }),
      { status: 201, headers: { "cache-control": "no-store" } },
    );
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.enquiries.post", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}
