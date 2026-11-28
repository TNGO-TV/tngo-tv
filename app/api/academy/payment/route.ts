import { logError } from "../../../../lib/server/log";
import {
  requireAcademyLearner,
  readAcademyLearnerJson,
  academyLearnerError,
  AcademyLearnerInputError,
} from "../../../../lib/server/academy-learner";
import { createD1Checkout, confirmD1Checkout } from "../../../../lib/server/academy-d1-checkout";
export async function POST(request: Request) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readAcademyLearnerJson<{
      courseId?: string;
      paymentIntentId?: string;
      sessionId?: string;
    }>(request, 4096);
    const confirmId =
      typeof body.sessionId === "string"
        ? body.sessionId
        : typeof body.paymentIntentId === "string"
          ? body.paymentIntentId
          : null;
    const result = confirmId
      ? await confirmD1Checkout(confirmId, auth.principal.accountUserId)
      : typeof body.courseId === "string" &&
          /^[A-Za-z0-9_-]{1,100}$/.test(body.courseId) &&
          /^[A-Za-z0-9-]{16,100}$/.test(request.headers.get("idempotency-key") ?? "")
        ? await createD1Checkout({
            courseId: body.courseId,
            email: auth.principal.actor,
            accountUserId: auth.principal.accountUserId,
            requestKey: request.headers.get("idempotency-key")!,
          })
        : null;
    if (!result)
      throw new AcademyLearnerInputError(
        "ACADEMY_CHECKOUT_INVALID",
        "Invalid checkout request.",
        400,
      );
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    const failureResponse = academyLearnerError(error);
    if (
      failureResponse.status >= 500 &&
      !request.signal.aborted &&
      !(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError"))
    )
      logError("academy.payment.post", error, { request, status: failureResponse.status });
    return failureResponse;
  }
}
