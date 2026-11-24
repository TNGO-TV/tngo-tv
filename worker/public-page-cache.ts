import { deviceFromRequest } from "../app/viewport";

/** Public pages that render the same for every visitor (no account, no cookies read on the
 * server): served from the edge copy, refreshed in the background once it is a minute old. */
const PUBLIC_PAGES = new Set(["/", "/news", "/calendar", "/creators", "/legal"]);
const FRESH_MS = 60_000;
const KEEP_MS = 3_600_000;
const STORED_AT = "x-tngo-stored-at";

export function publicPageCacheEligible(request: Request) {
  const url = new URL(request.url);
  return request.method === "GET" && PUBLIC_PAGES.has(url.pathname) && !url.search
    && (request.headers.get("accept") ?? "").includes("text/html")
    && !request.headers.has("authorization") && !request.headers.has("rsc")
    && !request.headers.has("next-router-state-tree") && !request.headers.has("next-router-prefetch")
    && !request.headers.has("oai-authenticated-user-id") && !request.headers.has("oai-authenticated-user-email");
}

/** The edge key: the page, the build and the frame the server draws first (phone or desktop). */
export function publicPageKey(request: Request, build: string) {
  const url = new URL(request.url);
  url.searchParams.set("__public_build", build);
  url.searchParams.set("__public_device", deviceFromRequest(request.headers));
  return new Request(url.toString(), { headers: { accept: "text/html" } });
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
    if (response.status !== 200 || response.headers.has("set-cookie") || !(response.headers.get("content-type") ?? "").includes("text/html")) return false;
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
  if (response.status !== 200 || response.headers.has("set-cookie") || !(response.headers.get("content-type") ?? "").includes("text/html")) return response;
  const copy = response.clone();
  waitUntil(store(copy).catch(() => false));
  return deliver(response, "miss");
}
