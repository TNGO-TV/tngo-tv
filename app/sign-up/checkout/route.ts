import { PAYWALL_ENFORCED } from "../../../lib/domain/access";
import { joinDestination, joinPath } from "../../../lib/auth/join";
import { getAccess } from "../../../lib/server/access";
import { checkoutReturnCookie } from "../../../lib/server/account-join";
import { logError } from "../../../lib/server/log";
import { membershipCheckout } from "../../../lib/server/membership";
import { requireSameOrigin } from "../../../lib/server/request";
import { membershipInterval } from "../../../lib/domain/membership-plans";
import { invitationRequired } from "../../../lib/server/invitations";
import { getD1 } from "../../../db";

export async function POST(request: Request) {
  if (!PAYWALL_ENFORCED)
    return new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
  const denied = requireSameOrigin(request);
  if (denied) return denied;
  const url = new URL(request.url);
  const destination = joinDestination(url.searchParams.get("return_to"));
  const resume = joinPath(destination);
  const headers = new Headers({
    "cache-control": "private, no-store",
    "referrer-policy": "no-referrer",
  });
  const plan = url.searchParams.get("plan");
  const interval = plan === null ? "month" : membershipInterval(plan);
  if (!interval)
    return Response.json({ code: "MEMBERSHIP_PLAN_INVALID" }, { status: 400, headers });
  try {
    const access = await getAccess();
    if (!access.user) return new Response(null, { status: 401, headers });
    if (access.level !== "visitor") return Response.json({ url: resume }, { headers });
    const uninvited = await invitationRequired(getD1(), headers);
    if (uninvited) return uninvited;
    const checkout = await membershipCheckout(access.user.accountUserId, interval);
    if (checkout.status === 200 && "url" in checkout.body && checkout.body.url)
      headers.append(
        "set-cookie",
        await checkoutReturnCookie(access.user.accountUserId, destination),
      );
    return Response.json(checkout.body, { status: checkout.status, headers });
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.membership.join", error, { request, status: 503 });
    return Response.json({ code: "MEMBERSHIP_UNAVAILABLE" }, { status: 503, headers });
  }
}
