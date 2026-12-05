import { PAYWALL_ENFORCED } from "./lib/domain/access";
import { NextResponse, type NextRequest } from "next/server";

import { joinPath } from "./lib/auth/join";
import { clearCheckoutCookie, JOIN_COOKIE, resumeCheckout } from "./lib/server/account-join";
import { getCustomerContext } from "./lib/server/customer-context";

// Customer authentication is verified once in the Worker. The browser talks to Clerk's own
// frontend API domain directly; there is no Clerk proxy route on tngo.tv.
export default async function proxy(request: NextRequest) {
  const url = new URL(request.url);
  if (
    PAYWALL_ENFORCED &&
    request.method === "GET" &&
    url.pathname === "/account/billing" &&
    !url.search &&
    request.headers.get("sec-fetch-site") !== "same-origin"
  ) {
    const cookie = request.cookies.get(JOIN_COOKIE)?.value;
    const user = getCustomerContext()?.user;
    if (cookie && user) {
      const resume = await resumeCheckout(cookie, user.accountUserId);
      if (resume) {
        const response = NextResponse.redirect(new URL(resume, url), 303);
        response.headers.append("set-cookie", clearCheckoutCookie);
        response.headers.set("cache-control", "private, no-store");
        return response;
      }
    }
  }
  if (
    PAYWALL_ENFORCED &&
    request.method === "GET" &&
    url.pathname === "/account/community" &&
    url.searchParams.has("join_return_to")
  ) {
    const target = new URL(joinPath(url.searchParams.get("join_return_to") ?? "/"), url);
    target.searchParams.set("verification", "1");
    return NextResponse.rewrite(target);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/(api|trpc)(.*)", "/account/billing", "/account/community"],
};
