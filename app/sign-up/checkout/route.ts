import { PAYWALL_ENFORCED } from "../../../lib/domain/access";
import { joinDestination, joinPath } from "../../../lib/auth/join";
import { getAccess } from "../../../lib/server/access";
import { checkoutReturnCookie } from "../../../lib/server/account-join";
import { logError } from "../../../lib/server/log";
import { membershipCheckout } from "../../../lib/server/membership";
import { requireSameOrigin } from "../../../lib/server/request";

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
  const form = request.headers.get("accept")?.includes("text/html");
  function returnToJoin(error?: string) {
    const target = new URL(resume, url);
    if (error) target.searchParams.set("checkout_error", error);
    headers.set("location", target.href);
    return new Response(null, { status: 303, headers });
  }
  try {
    const access = await getAccess();
    if (!access.user) return form ? returnToJoin() : new Response(null, { status: 401, headers });
    if (access.level !== "visitor")
      return form ? returnToJoin() : Response.json({ url: resume }, { headers });
    const checkout = await membershipCheckout(access.user.accountUserId);
    if (checkout.status === 200 && "url" in checkout.body && checkout.body.url) {
      headers.append(
        "set-cookie",
        await checkoutReturnCookie(access.user.accountUserId, destination),
      );
      if (form) {
        // The provider URL was validated by membershipCheckout. Finish the same-origin
        // form POST first so CSP form-action does not block the GET to hosted checkout.
        const provider = checkout.body.url;
        headers.set("refresh", "0;url=" + provider);
        headers.set("content-type", "text/html; charset=utf-8");
        const href = provider
          .replaceAll("&", "&amp;")
          .replaceAll('"', "&quot;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
        return new Response(
          '<!doctype html><html lang="en"><title>Checkout</title><a href="' +
            href +
            '">Continue</a></html>',
          { headers },
        );
      }
    } else if (form) {
      return returnToJoin(
        "message" in checkout.body && checkout.body.message === "Membership opens soon."
          ? "closed"
          : "1",
      );
    }
    return Response.json(checkout.body, { status: checkout.status, headers });
  } catch (error) {
    if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
      logError("payments.membership.join", error, { request, status: 503 });
    if (form) return returnToJoin("1");
    return Response.json({ code: "MEMBERSHIP_UNAVAILABLE" }, { status: 503, headers });
  }
}
