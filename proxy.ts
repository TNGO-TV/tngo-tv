import { PAYWALL_ENFORCED } from "./lib/domain/access";
import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "./lib/server/clerk-configuration";

import { joinPath } from "./lib/auth/join";
import { clearCheckoutCookie, JOIN_COOKIE, resumeCheckout } from "./lib/server/account-join";
import { getCustomerContext } from "./lib/server/customer-context";

// Customer authentication is verified once in the Worker. Keep the SDK's proxy
// support separate so it cannot intercept Studio, webhooks or machine callers.
export default async function proxy(request: NextRequest, event: NextFetchEvent) {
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
  const config = clerkConfiguration(env as ClerkEnvironment);
  if (!config.enabled || !request.nextUrl.pathname.startsWith("/__clerk/"))
    return NextResponse.next();
  return clerkMiddleware({ publishableKey: config.publishableKey, secretKey: config.secretKey })(
    request,
    event,
  );
}

export const config = {
  matcher: ["/(api|trpc)(.*)", "/__clerk/:path*", "/account/billing", "/account/community"],
};
