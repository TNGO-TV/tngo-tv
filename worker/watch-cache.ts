import { logError } from "../lib/server/log";
import { deviceFromRequest } from "../app/viewport";
import type { PageMeasure } from "./public-page-cache";
/** Anonymous Watch HTML only. A DB revision changes transactionally with publication data. */
export function watchCacheEligible(request: Request) {
  const url = new URL(request.url);
  return (
    request.method === "GET" &&
    url.pathname === "/watch" &&
    request.headers.get("accept")?.includes("text/html") &&
    !request.headers.has("cf-access-jwt-assertion") &&
    !request.headers.has("cf-access-authenticated-user-email") &&
    !request.headers.has("next-action") &&
    !request.headers.has("next-router-state-tree") &&
    !request.headers.has("cookie") &&
    !request.headers.has("authorization") &&
    !request.headers.has("rsc") &&
    !request.headers.has("oai-authenticated-user-id") &&
    !request.headers.has("oai-authenticated-user-email") &&
    [...url.searchParams.keys()].every((key) => ["channel", "tab", "page", "tv"].includes(key))
  );
}
export async function cachedWatch(
  request: Request,
  db: D1Database,
  cache: Cache,
  load: () => Promise<Response>,
  build = "development",
  measure: PageMeasure = (_stage, run) => run(),
) {
  const render = () => measure("render", load);
  if (!watchCacheEligible(request)) return render();
  let revision: number | undefined;
  try {
    revision = (
      await measure("revision", () =>
        (db.withSession?.("first-primary") ?? db)
          .prepare("SELECT version FROM watch_public_revision WHERE id=1")
          .first<{ version: number }>(),
      )
    )?.version;
  } catch (error) {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.watch.revision", error, { request });
    return render();
  }
  if (!Number.isSafeInteger(revision)) return render();
  const url = new URL(request.url);
  url.searchParams.sort();
  url.searchParams.set("__watch_revision", String(revision));
  url.searchParams.set("__watch_build", build);
  url.searchParams.set("__watch_device", deviceFromRequest(request.headers));
  const key = new Request(url, { headers: { accept: "text/html" } });
  const deliver = (response: Response) => {
    const headers = new Headers(response.headers);
    headers.set("cache-control", "private, no-store");
    return new Response(response.body, { status: response.status, headers });
  };
  const hit = await measure("edge", () => cache.match(key));
  if (hit) return deliver(hit);
  const response = await render();
  if (
    response.status !== 200 ||
    response.headers.has("set-cookie") ||
    !response.headers.get("content-type")?.includes("text/html")
  )
    return response;
  const body = await response.clone().text();
  if (body.includes('class="wxRetry"')) return response;
  const headers = new Headers(response.headers);
  headers.set("cache-control", "public, max-age=300");
  await cache.put(key, new Response(body, { headers })).catch((error) => {
    if (!request?.signal?.aborted && (error as { name?: string } | null)?.name !== "AbortError")
      logError("public.watch.write", error, { request });
  });
  return deliver(response);
}
