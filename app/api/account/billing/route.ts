import { logError } from "../../../../lib/server/log";
import { getD1 } from "../../../../db";
import { getCustomerContext } from "../../../../lib/server/customer-context";
import { getCustomerBillingHistory } from "../../../../lib/server/customer-billing";
const headers = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };
export async function GET(request: Request) {
  const user = getCustomerContext()?.user;
  if (!user) return Response.json({ code: "ACCOUNT_REQUIRED" }, { status: 401, headers });
  if (new URL(request.url).search)
    return Response.json({ code: "INVALID_BILLING_QUERY" }, { status: 400, headers });
  try {
    return Response.json(
      await getCustomerBillingHistory(getD1().withSession("first-primary"), user.accountUserId),
      { headers },
    );
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.billing.history", error, { request, status: 503 });
    return Response.json({ code: "BILLING_UNAVAILABLE" }, { status: 503, headers });
  }
}
