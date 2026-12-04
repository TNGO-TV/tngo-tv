import { logError } from "../../../../../lib/server/log";
import { getCustomerContext } from "../../../../../lib/server/customer-context";
import { membershipCheckout } from "../../../../../lib/server/membership";
import { requireSameOrigin } from "../../../../../lib/server/request";
const headers = { "cache-control": "private, no-store" };
export async function POST(request: Request) {
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const user = getCustomerContext()?.user;
  if (!user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
  try {
    const result = await membershipCheckout(user.accountUserId);
    return Response.json(result.body, { status: result.status, headers });
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.membership.checkout", error, { request, status: 503 });
    return Response.json({ code: "MEMBERSHIP_UNAVAILABLE" }, { status: 503, headers });
  }
}
