import { logError } from "./log";

/**
 * One answer shared by everyone in a data centre for a few seconds. A live show is polled by every
 * viewer; without this each poll would be a database read. Only for answers that are the same for
 * every visitor.
 */
export async function briefCopy(request: Request, seconds: number, answer: () => Promise<unknown>) {
  const cache =
    typeof caches === "undefined"
      ? undefined
      : (caches as CacheStorage & { default?: Cache }).default;
  const url = new URL(request.url);
  const key = new Request(`${url.origin}${url.pathname}`);
  const deliver = (body: BodyInit | null) =>
    new Response(body, {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return deliver(hit.body);
  const body = JSON.stringify(await answer());
  await cache
    ?.put(
      key,
      new Response(body, {
        headers: {
          "content-type": "application/json",
          "cache-control": `public, max-age=${seconds}`,
        },
      }),
    )
    .catch((error) => logError("live-shopping.copy", error, { request }));
  return deliver(body);
}
