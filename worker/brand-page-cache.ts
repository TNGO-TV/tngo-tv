import { logError } from "../lib/server/log";
/** Direct callers can cache anonymous HTML. The Worker also supplies validated public navigation keys. */
export function isCacheableBrandRequest(request: Request) {
  const url = new URL(request.url);
  return (
    request.method === "GET" &&
    /^\/brands(?:\/[a-z0-9-]+)?$/.test(url.pathname) &&
    !url.search &&
    !request.headers.has("authorization") &&
    !request.headers.has("cookie") &&
    !request.headers.has("oai-authenticated-user-id") &&
    !request.headers.has("oai-authenticated-user-email") &&
    !request.headers.has("next-router-prefetch") &&
    !request.headers.has("rsc") &&
    !request.headers.has("next-router-state-tree") &&
    request.headers.get("accept")?.includes("text/html")
  );
}

/** The Watch revision advances in the same D1 transaction as publication, rights or artwork changes. */
export async function brandPublicationRevision(db: D1Database) {
  const [row] = await db.batch<{ revision: number }>([
    db.prepare("SELECT version AS revision FROM watch_public_revision WHERE id = 1"),
  ]);
  const revision = row.results?.[0]?.revision;
  if (!row.success || revision == null) throw new Error("BRAND_REVISION_UNAVAILABLE");
  return String(revision);
}

export async function withBrandPageCache(
  request: Request,
  db: D1Database,
  cache: Cache | undefined,
  build: string,
  render: () => Promise<Response>,
  waitUntil: (promise: Promise<unknown>) => void,
  publicKey?: Request,
) {
  if (!cache || (!publicKey && !isCacheableBrandRequest(request))) return render();
  let revision: string;
  try {
    revision = await brandPublicationRevision(db);
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.brand-page.revision", error, { request });
    return render();
  }

  const key = new URL(publicKey?.url ?? request.url);
  if (request.headers.has("cookie")) key.searchParams.set("__visitor", "1");
  key.searchParams.set("__brand_revision", revision);
  key.searchParams.set("__build", build);
  const contentType = publicKey?.headers.get("accept") ?? "text/html";
  const cacheRequest = new Request(key, { headers: { accept: contentType } });
  const stored = await cache.match(cacheRequest).catch((error) => {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.brand-page.read", error, { request });
    return undefined;
  });
  const response = stored ?? (await render());
  if (
    response.status !== 200 ||
    response.headers.has("set-cookie") ||
    !response.headers.get("content-type")?.includes(contentType)
  )
    return response;

  if (!stored) {
    const copy = response.clone();
    const headers = new Headers(copy.headers);
    headers.set("cache-control", "public, max-age=3600");
    waitUntil(
      cache.put(cacheRequest, new Response(copy.body, { status: 200, headers })).catch((error) => {
        if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
          logError("public.brand-page.write", error, { request });
      }),
    );
  }
  const headers = new Headers(response.headers);
  headers.set("cache-control", "public, max-age=0, must-revalidate");
  return new Response(response.body, { status: response.status, headers });
}
