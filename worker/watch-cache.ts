/** Anonymous Watch HTML only. A DB revision changes transactionally with publication data. */
export function watchCacheEligible(request: Request) {
  const url = new URL(request.url);
  return request.method === "GET" && url.pathname === "/watch" && request.headers.get("accept")?.includes("text/html")
    && !request.headers.has("cookie") && !request.headers.has("authorization") && !request.headers.has("rsc")
    && !request.headers.has("oai-authenticated-user-id") && !request.headers.has("oai-authenticated-user-email")
    && [...url.searchParams.keys()].every(key => ["channel", "tab", "page", "tv"].includes(key));
}
export async function cachedWatch(request: Request, db: D1Database, cache: Cache, load: () => Promise<Response>) {
  if (!watchCacheEligible(request)) return load();
  let revision: number | undefined;
  try { revision = (await db.prepare("SELECT version FROM watch_public_revision WHERE id=1").first<{ version: number }>())?.version; }
  catch { return load(); }
  if (!Number.isSafeInteger(revision)) return load();
  const url = new URL(request.url); url.searchParams.sort(); url.searchParams.set("__watch_revision", String(revision)); url.searchParams.set("__watch_build", "20261023-2");
  const key = new Request(url, { headers: { accept: "text/html" } });
  const deliver = (response: Response) => {
    const headers = new Headers(response.headers); headers.set("cache-control", "private, no-store");
    return new Response(response.body, { status: response.status, headers });
  };
  const hit = await cache.match(key);
  if (hit) return deliver(hit);
  const response = await load();
  if (response.status !== 200 || response.headers.has("set-cookie") || !response.headers.get("content-type")?.includes("text/html")) return response;
  const body = await response.clone().text();
  if (body.includes('class="wxRetry"')) return response;
  const headers = new Headers(response.headers); headers.set("cache-control", "public, max-age=300");
  await cache.put(key, new Response(body, { headers })).catch(() => {});
  return deliver(response);
}
