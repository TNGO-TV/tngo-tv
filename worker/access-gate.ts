import type { RouteLevel } from "../lib/domain/access";
import { getAccess } from "../lib/server/access";
import { getCustomerContext } from "../lib/server/customer-context";
import { logError } from "../lib/server/log";

/** Runs inside the verified request context, before dispatch to an application handler. */
export async function enforceRouteAccess(request: Request, required: RouteLevel | undefined) {
  if (required === "visitor" || required === "studio" || required === "machine") return null;
  const headers = { "cache-control": "private, no-store" };
  if (!required) {
    // Unlisted paths get the same answer the application gives an unmatched URL.
    if (/^\/api(?:\/|$)/.test(new URL(request.url).pathname))
      return Response.json({ error: "NOT_FOUND" }, { status: 404, headers });
    return new Response("Not Found", {
      status: 404,
      headers: { ...headers, "content-type": "text/plain;charset=UTF-8" },
    });
  }
  let error = "AUTHENTICATION_REQUIRED";
  let status = 401;
  if (getCustomerContext()?.user) {
    if (required === "signed_in") return null;
    try {
      const { level } = await getAccess();
      if (level === "member" || (level === "member_unverified" && required === level)) return null;
      error = level === "visitor" ? "MEMBERSHIP_REQUIRED" : "VERIFICATION_REQUIRED";
      status = 403;
    } catch (error) {
      if (!request.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
        logError("public.access.authorize", error, { request, status: 503 });
      return Response.json({ error: "ACCESS_UNAVAILABLE" }, { status: 503, headers });
    }
  }
  const url = new URL(request.url);
  const path = decodeURIComponent(url.pathname).replace(/\/$/, "");
  if (path.startsWith("/api/") || path === "/sign-up/checkout")
    return Response.json({ error }, { status, headers });

  // Flight and document requests must resume the same page after joining.
  url.pathname = url.pathname.replace(/\.rsc\/?$/, "") || "/";
  if (url.searchParams.has("_rsc")) url.searchParams.delete("_rsc");
  const destination = url.pathname + url.search;
  const join = new URL("/sign-up", url);
  join.searchParams.set("return_to", destination);
  return new Response(null, {
    status: request.method === "GET" || request.method === "HEAD" ? 307 : 303,
    headers: { ...headers, location: join.href },
  });
}
