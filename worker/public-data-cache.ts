import { logError } from "../lib/server/log";

/** The app's public data: the same answer for every visitor and member, because none of these
 * routes reads who is asking. Each one costs several reads of the single D1 database, so a busy
 * launch would queue every person behind the same questions. A data centre keeps an answer for
 * a few seconds instead. A publish or withdrawal reaches everyone within KEEP_MS. */
const PUBLIC_DATA: [RegExp, string[]][] = [
  [/^\/api\/v1\/homepage$/, []],
  [/^\/api\/v1\/news$/, ["limit"]],
  [/^\/api\/v1\/calendar$/, ["limit", "month", "upcoming"]],
  [/^\/api\/v1\/calendar\/[a-z0-9][a-z0-9-]{0,99}$/, []],
  [/^\/api\/v1\/channels\/founding-brands$/, []],
  [/^\/api\/mobile\/v1\/(?:catalogue|squad|settings)$/, []],
  [/^\/api\/mobile\/v1\/(?:brands|news)\/[a-z0-9-]{1,160}$/, []],
];
const FRESH_MS = 10_000;
const KEEP_MS = 30_000;
const STORED_AT = "x-tngo-stored-at";
const CLIENT_CACHE = "x-tngo-client-cache";
/** Refreshes this isolate already has under way, so an expiry starts one and not hundreds. */
const refreshing = new Set<string>();

/** A bearer token does not change these answers, so members share the copy. Cookies and a page's
 * Origin do take part in other decisions (browser sessions, cross-site headers): never shared. */
export function publicDataRequest(request: Request) {
  if (request.method !== "GET" || request.headers.has("cookie") || request.headers.has("origin"))
    return false;
  const url = new URL(request.url);
  const keys = [...url.searchParams.keys()];
  return PUBLIC_DATA.some(
    ([path, allowed]) =>
      path.test(url.pathname) &&
      new Set(keys).size === keys.length &&
      keys.every((key) => allowed.includes(key)),
  );
}

function deliver(stored: Response, state: string) {
  const headers = new Headers(stored.headers);
  const client = headers.get(CLIENT_CACHE);
  headers.delete(STORED_AT);
  headers.delete(CLIENT_CACHE);
  // The phone or browser keeps following the route's own rule.
  if (client) headers.set("cache-control", client);
  else headers.delete("cache-control");
  headers.set("x-tngo-edge", state);
  return new Response(stored.body, { status: stored.status, headers });
}

export async function cachedPublicData(
  request: Request,
  cache: Cache | undefined,
  build: string,
  load: () => Promise<Response>,
  waitUntil: (promise: Promise<unknown>) => void,
  now = Date.now(),
) {
  if (!cache || !publicDataRequest(request)) return load();
  const url = new URL(request.url);
  url.searchParams.sort();
  url.searchParams.set("__public_data_build", build);
  const key = new Request(url.toString());
  const report = (scope: string) => (error: unknown) => {
    if (!request.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError(scope, error, { request });
    return undefined;
  };
  // Only a good answer is kept. An outage or a missing record is asked again every time.
  const store = async (response: Response) => {
    if (
      response.status !== 200 ||
      response.headers.has("set-cookie") ||
      !response.headers.get("content-type")?.includes("application/json")
    )
      return;
    const headers = new Headers(response.headers);
    headers.set(CLIENT_CACHE, headers.get("cache-control") ?? "");
    headers.set("cache-control", `public, max-age=${KEEP_MS / 1000}`);
    headers.set(STORED_AT, String(Date.now()));
    await cache.put(key, new Response(response.body, { status: 200, headers }));
  };
  const hit = await cache.match(key).catch(report("public.data.read"));
  if (hit) {
    const age = now - Number(hit.headers.get(STORED_AT) ?? 0);
    if (Number.isFinite(age) && age >= 0 && age < KEEP_MS) {
      if (age >= FRESH_MS && !refreshing.has(key.url)) {
        refreshing.add(key.url);
        waitUntil(
          load()
            .then(store)
            .catch(report("public.data.refresh"))
            .finally(() => refreshing.delete(key.url)),
        );
      }
      return deliver(hit, age >= FRESH_MS ? "stale" : "hit");
    }
  }
  const response = await load();
  waitUntil(store(response.clone()).catch(report("public.data.write")));
  return response;
}
