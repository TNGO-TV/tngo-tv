/** Canonical entry points share the existing application's authentication and role gates. */
const SERVICE_ENTRY_PATHS: Readonly<Record<string, string>> = {
  "studio.tngo.tv": "/studio",
  "creators.tngo.tv": "/channel-studio",
  "brands.tngo.tv": "/brand-studio",
};

export function serviceEntryRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  const destination = SERVICE_ENTRY_PATHS[url.hostname];
  if (!destination) return null;
  if (!["GET", "HEAD"].includes(request.method)) {
    return new Response("Use the canonical application endpoint.", {
      status: 405,
      headers: { allow: "GET, HEAD", "cache-control": "no-store" },
    });
  }
  url.protocol = "https:";
  url.hostname = "tngo.tv";
  url.port = "";
  if (url.pathname === "/") url.pathname = destination;
  return new Response(null, {
    status: 302,
    headers: { location: url.toString(), "cache-control": "no-store" },
  });
}

/** Preserve application hosts; production Clerk is configured for tngo.tv. */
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
