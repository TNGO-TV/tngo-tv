import { ROUTE_ACCESS, routeAccess } from "../lib/domain/access";

export const sectionHosts = new Map([
  ["https://academy.tngo.tv", "/academy"],
  ["https://brands.tngo.tv", "/brands"],
  ["https://creators.tngo.tv", "/creators"],
]);

// Old application paths are still used internally for access checks and rendering.
// Keep asset and API requests on their actual origin, including same-origin writes.
export function sectionRequest(request: Request): Request | Response {
  const url = new URL(request.url);
  const section = sectionHosts.get(url.origin);
  if (!section) return request;
  const path = url.pathname;
  if (/^\/(api|assets|_vinext|_next)(\/|$)/.test(path)) return request;
  if (path !== "/" && /\.[^/]+$/.test(path) && !path.endsWith(".rsc")) return request;

  const redirect = (destination: URL) =>
    request.method !== "GET" && request.method !== "HEAD"
      ? new Response(null, { status: 405, headers: { allow: "GET, HEAD" } })
      : new Response(null, {
          status: 307,
          headers: { location: destination.href, "cache-control": "no-store" },
        });
  for (const [origin, prefix] of sectionHosts) {
    if (path === prefix || path.startsWith(prefix + "/")) {
      const destination = new URL(origin);
      destination.pathname = path.slice(prefix.length) || "/";
      destination.search = url.search;
      return redirect(destination);
    }
  }
  const mapped = section + (path === "/" ? "" : path);
  if (
    path !== "/" &&
    !Object.hasOwn(ROUTE_ACCESS, mapped.replace(/\.rsc$/, "").replace(/\/$/, "")) &&
    routeAccess(path) !== undefined
  ) {
    url.hostname = "tngo.tv";
    return redirect(url);
  }
  url.pathname = mapped;
  return new Request(url, request);
}

// Resolve the application's links against the rendered route, before changing its
// public host. In particular, "/" in the shared navigation always means TNGO home.
export function publicSectionLink(href: string, rendered: URL) {
  if (!href || href.startsWith("#")) return href;
  const url = new URL(href, rendered);
  if (url.origin !== "https://tngo.tv" && url.origin !== rendered.origin) return href;
  for (const [origin, prefix] of sectionHosts) {
    if (url.pathname === prefix || url.pathname.startsWith(prefix + "/")) {
      if (/\.[^/]+$/.test(url.pathname)) return href;
      return origin + (url.pathname.slice(prefix.length) || "/") + url.search + url.hash;
    }
  }
  url.hostname = "tngo.tv";
  return url.href;
}

export function sectionDocument(response: Response, rendered: URL) {
  if (!response.headers.get("content-type")?.startsWith("text/html")) return response;
  return new HTMLRewriter()
    .on("a[href], link[rel=canonical]", {
      element(element) {
        const href = element.getAttribute("href");
        if (!href) return;
        const destination = publicSectionLink(href, rendered);
        if (destination === href) return;
        element.setAttribute("href", destination);
        // Next Link checks the target before intercepting the click for client routing.
        if (element.tagName === "a" && !element.hasAttribute("target"))
          element.setAttribute("target", "_top");
      },
    })
    .transform(response);
}
