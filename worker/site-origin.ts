/** Only legacy website navigation moves hosts; application pages live on tngo.tv. */
export function legacyWebsiteRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (url.hostname !== "tngotv.com" || !["GET", "HEAD"].includes(request.method)) return null;
  // Preserve registered provider callbacks, APIs and machine endpoints during migration.
  if (url.pathname.startsWith("/api/") || ["/callback", "/signin-with-chatgpt", "/signout-with-chatgpt"].includes(url.pathname)) return null;
  url.protocol = "https:";
  url.hostname = "tngo.tv";
  url.port = "";
  return new Response(null, { status: 308, headers: { location: url.toString(), "cache-control": "no-store" } });
}
