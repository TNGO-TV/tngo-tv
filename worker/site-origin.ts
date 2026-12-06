import { ROUTE_ACCESS, routeAccess } from "../lib/domain/access";

/**
 * TNGO is one site on one host. The section subdomains that were briefly live
 * (academy., brands., creators. and studio.tngo.tv) permanently redirect to the
 * matching path on tngo.tv, so bookmarks, shared links and search results keep
 * working and search engines move their signals to the path URLs.
 */
const RETIRED_SECTION_HOSTS: Readonly<Record<string, string>> = {
  "academy.tngo.tv": "/academy",
  "brands.tngo.tv": "/brands",
  "creators.tngo.tv": "/creators",
  "studio.tngo.tv": "/studio",
};

function sectionPath(prefix: string, path: string) {
  // Assets, APIs and framework files were always served from the site root.
  if (/^\/(?:api|assets|_vinext|_next)(?:\/|$)/.test(path)) return path;
  if (path !== "/" && /\.[^/]+$/.test(path) && !path.endsWith(".rsc")) return path;
  // A link that already carries the section, or names another section, keeps its path.
  if (path === prefix || path.startsWith(prefix + "/")) return path;
  const prefixed = prefix + (path === "/" ? "" : path);
  if (path === "/") return prefixed;
  const route = prefixed.replace(/\.rsc$/, "").replace(/\/$/, "");
  // Section pages win, so Studio's Brands, Academy and News tools stay in Studio.
  if (Object.hasOwn(ROUTE_ACCESS, route)) return prefixed;
  // Shared pages such as /search or /sign-in were served on every section host.
  return routeAccess(path) !== undefined ? path : prefixed;
}

export function retiredSectionHostRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  const prefix = RETIRED_SECTION_HOSTS[url.hostname];
  if (!prefix) return null;
  const destination = new URL("https://tngo.tv");
  destination.pathname = sectionPath(prefix, url.pathname);
  destination.search = url.search;
  // 301 for pages; 308 keeps the method and body of any other request.
  const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
  return new Response(null, {
    status,
    headers: {
      location: destination.href,
      "cache-control": "public, max-age=86400",
    },
  });
}
