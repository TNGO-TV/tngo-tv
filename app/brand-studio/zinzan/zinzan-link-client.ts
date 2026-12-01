// Browser side of the Zin.Zan link. Answers are states only; the screens that show them come from
// approved frames (group C, not yet approved), so nothing here renders words.

export type ZinzanTabState =
  "linked" | "unlinked" | "refused" | "conflict" | "unavailable" | "not_found";

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

const known = new Set<ZinzanTabState>([
  "linked",
  "unlinked",
  "refused",
  "conflict",
  "unavailable",
  "not_found",
]);

export function zinzanLinkPath(slug: string) {
  return `/api/brand-studio/channels/${encodeURIComponent(slug)}/zinzan/link`;
}

async function stateOf(request: Promise<Response>): Promise<ZinzanTabState> {
  try {
    const response = await request;
    const body = (await response.json()) as { state?: unknown } | null;
    const state = body?.state;
    return typeof state === "string" && known.has(state as ZinzanTabState)
      ? (state as ZinzanTabState)
      : "unavailable";
  } catch {
    return "unavailable";
  }
}

export function readZinzanTab(slug: string, fetcher: Fetcher = fetch, signal?: AbortSignal) {
  return stateOf(
    fetcher(zinzanLinkPath(slug), { cache: "no-store", credentials: "same-origin", signal }),
  );
}

export function sendZinzanLink(slug: string, linkCode: string, fetcher: Fetcher = fetch) {
  return stateOf(
    fetcher(zinzanLinkPath(slug), {
      method: "POST",
      cache: "no-store",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ linkCode: linkCode.trim() }),
    }),
  );
}

export function sendZinzanUnlink(slug: string, fetcher: Fetcher = fetch) {
  return stateOf(
    fetcher(zinzanLinkPath(slug), {
      method: "DELETE",
      cache: "no-store",
      credentials: "same-origin",
    }),
  );
}

/** The tab is offered only where the server serves Zin.Zan (founding brands until opened). */
export function zinzanTabOffered(state: ZinzanTabState | null) {
  return state !== null && state !== "not_found";
}
