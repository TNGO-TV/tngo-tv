// Only the viewer-free catalogue projection accepts public pagination. Authenticated
// cursors encode an account scope and must never become Cache API keys.
export function publicCatalogURL(request: Request) {
  const url = new URL(request.url);
  if (
    url.origin !== "https://tngo.tv" ||
    url.pathname !== "/api/v1/catalog/home" ||
    !["GET", "HEAD"].includes(request.method)
  )
    return null;
  for (const name of request.headers.keys()) {
    // The Worker overwrites these from request.cf before dispatch.
    if (/^x-tngo-edge-(?:country|asn|bot-score|verified-bot)$/.test(name)) continue;
    if (/^(?:cookie|authorization|proxy-authorization|origin|range|rsc|forwarded)$/.test(name))
      return null;
    if (/^(?:if-|cf-access-|oai-|next-|x-(?!forwarded-for$|forwarded-proto$|real-ip$))/.test(name))
      return null;
  }
  const language = request.headers.get("accept-language");
  if (language !== null && !/^en(?:-US)?(?:,en;q=0\.9)?$/i.test(language)) return null;
  const page = new URL(url.pathname, url.origin);
  for (const [key, value] of url.searchParams) {
    if (/^(utm_(source|medium|campaign|term|content)|gclid|fbclid)$/.test(key)) continue;
    if (page.searchParams.has(key)) return null;
    if (key === "limit" && /^(?:[1-9]|[1-4]\d|50)$/.test(value)) page.searchParams.set(key, value);
    else if (key === "cursor" && /^public-[1-9]\d{0,4}$/.test(value))
      page.searchParams.set(key, value);
    else return null;
  }
  page.searchParams.sort();
  return page;
}
