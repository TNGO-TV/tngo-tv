import { requireAcademyLearner, readAcademyLearnerJson, academyLearnerError, AcademyLearnerInputError } from "../../../../lib/server/academy-learner";
import { createEmbeddedCheckout, confirmEmbeddedCheckout } from "../../../../lib/server/odoo/embedded-checkout";
export async function POST(request: Request) {
  const auth = await requireAcademyLearner(request, { sameOrigin: true });
  if (auth.response) return auth.response;
  try {
    const body = await readAcademyLearnerJson<{ courseId?: string; paymentIntentId?: string; sessionId?: string }>(request, 4096);
    const confirmId = typeof body.sessionId === "string" ? body.sessionId
      : typeof body.paymentIntentId === "string" ? body.paymentIntentId
      : null;
    const result = confirmId
      ? await confirmEmbeddedCheckout(confirmId, auth.principal.accountUserId, auth.principal.actor)
      : typeof body.courseId === "string" && /^odoo_\d+$/.test(body.courseId) && /^[A-Za-z0-9-]{16,100}$/.test(request.headers.get("idempotency-key") ?? "")
        ? await createEmbeddedCheckout({ courseId: body.courseId, email: auth.principal.actor, accountUserId: auth.principal.accountUserId, requestKey: request.headers.get("idempotency-key")! })
        : null;
    if (!result) throw new AcademyLearnerInputError("ACADEMY_CHECKOUT_INVALID", "Invalid checkout request.", 400);
    return Response.json(result, { headers: { "cache-control": "private, no-store" } });
  } catch (error) { return academyLearnerError(error); }
}
