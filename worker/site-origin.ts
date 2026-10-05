/** Keep the requested host. Clerk production keys load only on tngotv.com. */
const APPLICATION_HOSTS = new Set(["tngotv.com", "tngo.tv", "tngo-tv.zenas-capetown.chatgpt.site"]);

export function legacyWebsiteRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (!APPLICATION_HOSTS.has(url.hostname) || !["GET", "HEAD"].includes(request.method)) return null;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname;
  const legacy = path.match(/^\/manufacturers(\/.*)?$/);
  if (!legacy) return null;
  url.protocol = "https:";
  url.port = "";
  url.pathname = `/brands${legacy[1] ?? ""}`;
  return new Response(null, { status: 308, headers: { location: url.toString(), "cache-control": "no-store" } });
}
