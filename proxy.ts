import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { env } from "cloudflare:workers";
import { clerkConfiguration, type ClerkEnvironment } from "./lib/server/clerk-configuration";

// Customer authentication is verified once in the Worker. Keep the SDK's proxy
// support separate so it cannot intercept Studio, webhooks or machine callers.
export default function proxy(request: NextRequest, event: NextFetchEvent) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  if (!config.enabled || !request.nextUrl.pathname.startsWith("/__clerk/"))
    return NextResponse.next();
  return clerkMiddleware({ publishableKey: config.publishableKey, secretKey: config.secretKey })(
    request,
    event,
  );
}

export const config = {
  matcher: ["/(api|trpc)(.*)", "/__clerk/:path*"],
};
