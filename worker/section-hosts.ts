import { ROUTE_ACCESS, routeAccess } from "../lib/domain/access";

import { publicSectionLink, sectionHosts } from "../lib/domain/section-urls";
export { publicSectionLink };

// Old application paths are still used internally for access checks and rendering.
// Keep asset and API requests on their actual origin, including same-origin writes.
export function sectionRequest(request: Request): Request | Response {
  const url = new URL(request.url);
  const section = sectionHosts.get(url.origin);
  if (!section) return request;
  const path = url.pathname;
  if (/^\/(api|assets|_vinext|_next)(\/|$)/.test(path)) return request;
  if (path !== "/" && /\.[^/]+$/.test(path) && !path.endsWith(".rsc")) return request;

  // Link prefetches ask for the original application path even when their anchor
  // navigates to another host. Render Flight data locally under the same access check.
  const flight =
    (request.method === "GET" || request.method === "HEAD") &&
    (path.endsWith(".rsc") || request.headers.get("rsc") === "1");
  const redirect = (destination: URL) =>
    request.method !== "GET" && request.method !== "HEAD"
      ? new Response(null, { status: 405, headers: { allow: "GET, HEAD" } })
      : new Response(null, {
          status: 307,
          headers: { location: destination.href, "cache-control": "no-store" },
        });
  // Studio has tools named Brands, Academy and News. Their short paths belong
  // to the workspace, including when the router requests a Flight response.
  if (
    section === "/studio" &&
    Object.hasOwn(ROUTE_ACCESS, section + path.replace(/\.rsc$/, "").replace(/\/$/, ""))
  ) {
    url.pathname = section + (path === "/" ? "" : path);
    return new Request(url, request);
  }
  for (const [origin, prefix] of sectionHosts) {
    if (path === prefix || path.startsWith(prefix + "/")) {
      if (flight && routeAccess(path) !== undefined) return request;
      const destination = new URL(origin);
      destination.pathname = path.slice(prefix.length) || "/";
      destination.search = url.search;
      return redirect(destination);
    }
  }
  const mapped = section + (path === "/" ? "" : path === "/.rsc" ? ".rsc" : path);
  if (
    path !== "/" &&
    !Object.hasOwn(ROUTE_ACCESS, mapped.replace(/\.rsc$/, "").replace(/\/$/, "")) &&
    routeAccess(path) !== undefined
  ) {
    if (flight) return request;
    url.hostname = "tngo.tv";
    return redirect(url);
  }
  url.pathname = mapped;
  return new Request(url, request);
}

export function sectionDocument(response: Response, rendered: URL) {
  const location = response.headers.get("location");
  if (location && response.status >= 300 && response.status < 400) {
    const destination = publicSectionLink(location, rendered);
    if (destination === location) return response;
    const headers = new Headers(response.headers);
    headers.set("location", destination);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  return new HTMLRewriter()
    .on("a[href], link[rel=canonical]", {
      element(element) {
        const href = element.getAttribute("href");
        if (!href) return;
        if (href.startsWith("https://studio.tngo.tv/")) return;
        const destination = publicSectionLink(href, rendered);
        if (destination === href) return;
        element.setAttribute("href", destination);
        // Next Link checks the target before intercepting the click for client routing.
        if (element.tagName === "a" && !element.hasAttribute("target"))
          element.setAttribute("target", "_top");
      },
    })
    .on('meta[property="og:url"]', {
      element(element) {
        const url = element.getAttribute("content");
        if (url) element.setAttribute("content", publicSectionLink(url, rendered));
      },
    })
    .transform(response);
}
