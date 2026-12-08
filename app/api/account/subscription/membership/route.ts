import { logError } from "../../../../../lib/server/log";
import { getCustomerContext } from "../../../../../lib/server/customer-context";
import { membershipCheckout } from "../../../../../lib/server/membership";
import { requireSameOrigin } from "../../../../../lib/server/request";
import { membershipInterval } from "../../../../../lib/domain/membership-plans";
import { invitationRequired } from "../../../../../lib/server/invitations";
import { getD1 } from "../../../../../db";
const headers = { "cache-control": "private, no-store" };
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
  // The body may name a plan, "month" (the default) or "year"; anything else it claims is ignored.
  const body: unknown = await request.json().catch(() => null);
  const named = body && typeof body === "object" ? (body as { plan?: unknown }).plan : undefined;
  // The welcome page asks Stripe to bring the new member back to it; anything else returns to billing.
  const returnPath =
    body && typeof body === "object" && (body as { returnTo?: unknown }).returnTo === "/welcome"
      ? "/welcome"
      : "/account/billing";
  const interval = named === undefined ? "month" : membershipInterval(named);
  if (!interval)
    return Response.json({ code: "MEMBERSHIP_PLAN_INVALID" }, { status: 400, headers });
  try {
    const uninvited = await invitationRequired(getD1(), headers);
    if (uninvited) return uninvited;
    const result = await membershipCheckout(user.accountUserId, interval, returnPath);
    return Response.json(result.body, { status: result.status, headers });
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.membership.checkout", error, { request, status: 503 });
    return Response.json({ code: "MEMBERSHIP_UNAVAILABLE" }, { status: 503, headers });
  }
}
