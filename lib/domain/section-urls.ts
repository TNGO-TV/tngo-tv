export const sectionHosts = new Map([
  ["https://studio.tngo.tv", "/studio"],
  ["https://academy.tngo.tv", "/academy"],
  ["https://brands.tngo.tv", "/brands"],
  ["https://creators.tngo.tv", "/creators"],
]);

// Resolve the application's links against the rendered route, before changing its
// public host. In particular, "/" in the shared navigation always means TNGO home.
export function publicSectionLink(href: string, rendered: URL) {
  if (!href || href.startsWith("#") || !URL.canParse(href, rendered)) return href;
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
