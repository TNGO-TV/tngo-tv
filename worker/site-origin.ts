/** Legacy Studio bookmarks enter the same role-gated route on the Studio host. */
export function serviceEntryRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.origin !== "https://tngo.tv" || !/^\/studio(?:\/|$)/.test(url.pathname)) return null;
  if (
    !["GET", "HEAD"].includes(request.method) ||
    request.headers.get("rsc") === "1" ||
    url.pathname.endsWith(".rsc")
  )
    return null;
  url.hostname = "studio.tngo.tv";
  url.pathname = url.pathname.slice("/studio".length) || "/";
  return new Response(null, {
    status: 307,
    headers: { location: url.href, "cache-control": "no-store" },
  });
}
