import { deviceFromRequest } from "../app/viewport";

/** Public pages that render the same for every visitor (no account, no cookies read on the
 * server): served from the edge copy, refreshed in the background once it is a minute old.
 * In-site navigation fetches the same pages as `<path>.rsc?_rsc=<hash>`; the hash covers every
 * header the payload varies by, so those payloads are kept per full URL too. */
const PUBLIC_PAGES = new Set(["/", "/news", "/calendar", "/creators", "/legal", "/brands", "/academy", "/shop"]);
const PUBLIC_PATTERNS = [/^\/brands\/[a-z0-9-]+$/];
const FRESH_MS = 60_000;
const KEEP_MS = 86_400_000;
const STORED_AT = "x-tngo-stored-at";
const RSC_TYPE = "text/x-component";

function publicPath(pathname: string) {
  return PUBLIC_PAGES.has(pathname) || PUBLIC_PATTERNS.some(pattern => pattern.test(pathname));
}

/** The page path of an in-site navigation payload (`/news.rsc`, `/.rsc` for the homepage). */
function rscPage(url: URL) {
  if (!url.pathname.endsWith(".rsc")) return null;
  const page = url.pathname.slice(0, -4) || "/";
  const params = [...url.searchParams.keys()];
  return params.length === 1 && params[0] === "_rsc" ? page : null;
}

export function publicPageCacheEligible(request: Request) {
  const url = new URL(request.url);
  const signedOut = !request.headers.has("authorization")
    && !request.headers.has("oai-authenticated-user-id") && !request.headers.has("oai-authenticated-user-email");
  if (request.method !== "GET" || !signedOut) return false;
  const rsc = rscPage(url);
  if (rsc !== null) return publicPath(rsc) && !request.headers.has("next-action") && !request.headers.has("x-rsc-action");
  return publicPath(url.pathname) && !url.search
    && (request.headers.get("accept") ?? "").includes("text/html")
    && !request.headers.has("rsc")
    && !request.headers.has("next-router-state-tree") && !request.headers.has("next-router-prefetch");
}

/** The edge key: the page, the build and the frame the server draws first (phone or desktop). */
export function publicPageKey(request: Request, build: string) {
  const url = new URL(request.url);
  url.searchParams.set("__public_build", build);
  url.searchParams.set("__public_device", deviceFromRequest(request.headers));
  return new Request(url.toString(), { headers: { accept: rscPage(new URL(request.url)) === null ? "text/html" : RSC_TYPE } });
}

function storable(response: Response, request: Request) {
  const type = response.headers.get("content-type") ?? "";
  const expected = rscPage(new URL(request.url)) === null ? "text/html" : RSC_TYPE;
  return response.status === 200 && !response.headers.has("set-cookie") && type.includes(expected);
}

function deliver(response: Response, state: string) {
  const headers = new Headers(response.headers);
  headers.delete(STORED_AT);
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  headers.set("x-tngo-edge", state);
  return new Response(response.body, { status: response.status, headers });
}

export async function cachedPublicPage(request: Request, cache: Cache | undefined, build: string, render: () => Promise<Response>, waitUntil: (promise: Promise<unknown>) => void, now = Date.now()) {
  if (!cache || !publicPageCacheEligible(request)) return render();
  const key = publicPageKey(request, build);
  const store = async (response: Response) => {
    if (!storable(response, request)) return false;
    const headers = new Headers(response.headers);
    headers.set("cache-control", `public, max-age=${KEEP_MS / 1000}`);
    headers.set(STORED_AT, String(Date.now()));
    await cache.put(key, new Response(response.body, { status: 200, headers }));
    return true;
  };
  const hit = await cache.match(key).catch(() => undefined);
  if (hit) {
    const age = now - Number(hit.headers.get(STORED_AT) ?? 0);
    if (Number.isFinite(age) && age >= 0 && age < KEEP_MS) {
      if (age >= FRESH_MS) waitUntil(render().then(store).catch(() => false));
      return deliver(hit, age >= FRESH_MS ? "stale" : "hit");
    }
  }
  const response = await render();
  if (!storable(response, request)) return response;
  const copy = response.clone();
  waitUntil(store(copy).catch(() => false));
  return deliver(response, "miss");
}
