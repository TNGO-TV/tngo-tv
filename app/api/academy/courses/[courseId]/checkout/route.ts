import { logError } from "../../../../../../lib/server/log";
import {
  requireAcademyLearner,
  academyLearnerError,
} from "../../../../../../lib/server/academy-learner";
import { createD1Checkout } from "../../../../../../lib/server/academy-d1-checkout";
export async function POST(request: Request, context: { params: Promise<{ courseId: string }> }) {
  // prettier-ignore
  const auth = await requireAcademyLearner(request,{sameOrigin:true});
  if (auth.response) return auth.response;
  try {
    return Response.json(
      await createD1Checkout({
        courseId: (await context.params).courseId,
        email: auth.principal.actor,
        accountUserId: auth.principal.accountUserId,
        requestKey: request.headers.get("idempotency-key") ?? "",
      }),
      { headers: { "cache-control": "private, no-store" } },
    );
  } catch (e) {
    const failureResponse = academyLearnerError(e);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(e instanceof Error && (e.name === "AbortError" || e.name === "SyntaxError"))
    )
      logError("academy.courses.checkout-post", e, { request, status: failureResponse.status });
    return failureResponse;
  }
}
