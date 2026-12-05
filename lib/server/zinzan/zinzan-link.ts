// Zin.Zan channel link: Brand Studio's server binds a brand's TNGO channel to its Zin.Zan store
// through Tank's service doors. The brand pastes the one-time link code from Zin.Zan; no person at
// TNGO or Tervory approves it. TNGO keeps no copy of the binding: Tank holds it and is read back
// here. The service token is sent only to the configured Tank origin and never logged or returned.

export type ZinzanLinkSettings = { tankOrigin: string; serviceToken: string };

export type ZinzanChannel = { id: string; slug: string };

export type ZinzanLinkState =
  | { state: "linked"; bindingId: string; slug: string }
  | { state: "unlinked"; released?: true }
  | { state: "refused" }
  | { state: "conflict" }
  | { state: "unavailable" };

type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

const LINK_CODE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Za-z0-9_-]{24}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TANK_TIMEOUT_MS = 10_000;

/** Both settings by name; null keeps the whole link off until the founder fills them. */
export function zinzanLinkSettings(source: Record<string, unknown>): ZinzanLinkSettings | null {
  const raw = source.ZINZAN_TANK_URL;
  const token = source.ZINZAN_TNGO_SERVICE_TOKEN;
  if (typeof raw !== "string" || typeof token !== "string" || !token || /[\r\n]/.test(token))
    return null;
  const url = URL.parse(raw);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    return null;
  if (url.pathname !== "/" && url.pathname !== "") return null;
  return { tankOrigin: url.origin, serviceToken: token };
}

/**
 * Who sees Zin.Zan (founder, 30 Nov 2026): TNGO's founding brands only, until the founder opens it.
 * Opening it is one setting, ZINZAN_OPEN_TO_ALL_CHANNELS, exactly "true"; nothing else changes.
 */
export function zinzanOpenFor(
  channel: { id: string },
  foundingChannelIds: ReadonlySet<string>,
  openToAll: unknown,
): boolean {
  return openToAll === "true" || foundingChannelIds.has(channel.id);
}

export function isLinkCode(value: unknown): value is string {
  return typeof value === "string" && LINK_CODE.test(value);
}

async function callTank(
  settings: ZinzanLinkSettings,
  path: string,
  body: Record<string, string>,
  fetcher: Fetcher,
): Promise<{ status: number; payload: unknown } | null> {
  try {
    const response = await fetcher(settings.tankOrigin + path, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + settings.serviceToken,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TANK_TIMEOUT_MS),
    });
    let payload: unknown = null;
    if (response.ok) {
      try {
        payload = await response.json();
      } catch {
        return null;
      }
    }
    return { status: response.status, payload };
  } catch {
    return null;
  }
}

function bindingFrom(payload: unknown, channel: ZinzanChannel): ZinzanLinkState {
  const binding = (payload as { binding?: unknown } | null)?.binding as
    { binding_id?: unknown; channel_id?: unknown; slug?: unknown } | null | undefined;
  if (binding === null) return { state: "unlinked" };
  if (
    !binding ||
    typeof binding.binding_id !== "string" ||
    !binding.binding_id ||
    binding.channel_id !== channel.id ||
    typeof binding.slug !== "string" ||
    !SLUG.test(binding.slug)
  )
    return { state: "unavailable" };
  return { state: "linked", bindingId: binding.binding_id, slug: binding.slug };
}

function refusal(status: number): ZinzanLinkState {
  if (status === 403) return { state: "refused" };
  if (status === 409) return { state: "conflict" };
  return { state: "unavailable" };
}

/** The channel's current binding, read from Tank. */
export async function readZinzanLink(
  settings: ZinzanLinkSettings,
  channel: ZinzanChannel,
  fetcher: Fetcher = fetch,
): Promise<ZinzanLinkState> {
  const answer = await callTank(
    settings,
    "/v1/services/tngo/zinzan/binding",
    { channel_id: channel.id },
    fetcher,
  );
  if (!answer || answer.status !== 200) return { state: "unavailable" };
  return bindingFrom(answer.payload, channel);
}

/** Bind with the brand's one-time code. A later approval replaces an earlier one in Tank. */
export async function linkZinzan(
  settings: ZinzanLinkSettings,
  channel: ZinzanChannel,
  input: { linkCode: string; approvedBy: string; approvedAt: Date },
  fetcher: Fetcher = fetch,
): Promise<ZinzanLinkState> {
  if (!isLinkCode(input.linkCode)) return { state: "refused" };
  if (!SLUG.test(channel.slug) || !input.approvedBy) return { state: "unavailable" };
  const answer = await callTank(
    settings,
    "/v1/services/tngo/zinzan/bind",
    {
      link_code: input.linkCode,
      channel_id: channel.id,
      channel_slug: channel.slug,
      approved_by: input.approvedBy,
      approved_at: input.approvedAt.toISOString(),
    },
    fetcher,
  );
  if (!answer) return { state: "unavailable" };
  if (answer.status !== 200) return refusal(answer.status);
  return bindingFrom(answer.payload, channel);
}

/** Undo from the same place: read the binding id from Tank, then release that binding. */
export async function unlinkZinzan(
  settings: ZinzanLinkSettings,
  channel: ZinzanChannel,
  input: { approvedBy: string; approvedAt: Date },
  fetcher: Fetcher = fetch,
): Promise<ZinzanLinkState> {
  const current = await readZinzanLink(settings, channel, fetcher);
  if (current.state !== "linked") return current;
  if (!input.approvedBy) return { state: "unavailable" };
  const answer = await callTank(
    settings,
    "/v1/services/tngo/zinzan/unbind",
    {
      binding_id: current.bindingId,
      channel_id: channel.id,
      approved_by: input.approvedBy,
      approved_at: input.approvedAt.toISOString(),
    },
    fetcher,
  );
  if (!answer) return { state: "unavailable" };
  return answer.status === 200 ? { state: "unlinked", released: true } : refusal(answer.status);
}
