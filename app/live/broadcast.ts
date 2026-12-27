// Zin.Zan's room has one show per Durable Object. Never fall back to its default show.
type Room = Readonly<{ show_id: string; tenant_id: string }>;
type Fields = Record<string, unknown>;
export type Picture = Readonly<{
  title: string;
  presenter: string;
  cue: string;
  stream_hls: string;
}>;
type Listener = () => void;
const fields = (value: unknown): value is Fields =>
  !!value && typeof value === "object" && !Array.isArray(value);
const counter = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const label = (value: unknown) =>
  typeof value === "string" && value.length <= 160 ? value.trim() : "";

// Check the raw authority and path. URL would erase dot segments, tabs and backslashes.
const mux =
  /^https:\/\/stream\.mux\.com\/[a-zA-Z0-9_-]+\.m3u8(?:\?token=[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+){2})?$/;
const cloudflare =
  /^https:\/\/customer-[a-z0-9]{1,54}\.cloudflarestream\.com\/[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+){0,2}\/manifest\/video\.m3u8$/;
export function broadcastHls(raw: unknown) {
  return typeof raw === "string" && raw.length <= 1024 && (mux.test(raw) || cloudflare.test(raw))
    ? raw
    : null;
}

// Only these public fields survive a frame. Never retain a room object, chat or arbitrary patch.
function project(data: Fields, previous?: ReturnType<typeof initial>) {
  const old = previous ?? initial();
  return {
    title: "title" in data ? label(data.title) : old.title,
    presenter: "presenter" in data ? label(data.presenter) : old.presenter,
    cue: "cue" in data ? label(data.cue) : old.cue,
    stream_hls: "stream_hls" in data ? broadcastHls(data.stream_hls) : old.stream_hls,
    live: "status" in data ? data.status === "live" : old.live,
    onAir: "on_air" in data ? data.on_air === true : old.onAir,
  };
}
function initial() {
  return {
    title: "",
    presenter: "",
    cue: "",
    stream_hls: null as string | null,
    live: false,
    onAir: false,
  };
}

export function roomUrl({ show_id, tenant_id }: Room) {
  if (
    tenant_id !== "tngo-official" ||
    typeof show_id !== "string" ||
    !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(show_id)
  )
    throw new Error("INVALID_BROADCAST_ROOM");
  // The upgrade is forwarded unchanged. The room also needs show_id in the query for wake-up.
  return `wss://zinzan.tervory.com/v1/zinzan/live/shows/${show_id}/ws?show_id=${show_id}&tenant_id=${tenant_id}`;
}

/** One instance per verified public room. The host supplies the authorized transport and
 * tenant-owned show from its catalogue, never a route parameter or viewer-selected URL. */
export function createBroadcastRoom(
  { show_id, tenant_id }: Room,
  connect: (url: string) => WebSocket,
  onDisconnect?: () => void,
) {
  const url = roomUrl({ show_id, tenant_id });
  const belongs = (data: Fields) =>
    (!("show_id" in data) || data.show_id === show_id) &&
    (!("tenant_id" in data) || data.tenant_id === tenant_id);
  const listeners = new Set<Listener>();
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let revision = -1,
    sequence: number | undefined,
    retries = 0;
  let waiting = true;
  let data = initial();
  let picture: Picture | null = null;
  function publish() {
    const { title, presenter, cue, stream_hls, live, onAir } = data;
    const next =
      live && onAir && title && stream_hls ? { title, presenter, cue, stream_hls } : null;
    if (!next && !picture) return;
    if (
      next &&
      picture &&
      picture.title === title &&
      picture.presenter === presenter &&
      picture.cue === cue &&
      picture.stream_hls === stream_hls
    )
      return;
    picture = next && Object.freeze(next);
    for (const listener of listeners) listener();
  }
  function disconnect() {
    clearTimeout(timer);
    const old = socket;
    socket = null;
    old?.close();
    waiting = true;
    data = initial();
    publish();
  }
  function retry() {
    if (onDisconnect) {
      onDisconnect();
      return;
    }
    disconnect();
    if (listeners.size && retries < 3) timer = setTimeout(open, 1000 * 2 ** retries++);
  }
  function sync() {
    if (waiting) return;
    waiting = true;
    timer = setTimeout(retry, 5000);
    try {
      socket?.send("sync");
    } catch {
      retry();
    }
  }
  function receive(raw: unknown) {
    if (typeof raw !== "string" || raw.length > 65536) return sync();
    if (raw === "pong") return;
    let frame: unknown;
    try {
      frame = JSON.parse(raw);
    } catch {
      return sync();
    }
    if (!fields(frame) || !belongs(frame)) return;
    const full = frame.type === "state";
    if (!full && (frame.type !== "delta" || waiting || frame.show_id !== show_id)) return;
    const body = full ? frame.state : frame.delta;
    if (!fields(body) || !belongs(body) || (full && body.show_id !== show_id)) return;
    const rev = full ? body.revision : frame.revision;
    const seq = frame.sequence ?? body.sequence;
    if (!counter(rev) || (seq !== undefined && !counter(seq))) return sync();
    if (rev < revision) return;
    if (!full) {
      // Viewer counts can repeat a revision without changing any playback fields.
      if (rev === revision && seq === undefined) return;
      if (seq !== undefined && sequence !== undefined && seq <= sequence) return;
      if (
        frame.base_revision !== revision ||
        rev > revision + 1 ||
        ("revision" in body && body.revision !== rev) ||
        (sequence !== undefined && seq !== sequence + 1)
      )
        return sync();
    } else {
      if (rev === revision && sequence !== undefined && seq !== undefined && seq < sequence) return;
      waiting = false;
      clearTimeout(timer);
    }
    revision = rev;
    sequence = seq;
    data = project(body, full ? undefined : data);
    publish();
  }
  function open() {
    try {
      const current = connect(url);
      socket = current;
      timer = setTimeout(retry, 5000);
      current.onmessage = (event) => {
        if (socket === current) receive(event.data);
      };
      current.onerror = current.onclose = () => {
        if (socket === current) retry();
      };
    } catch {
      retry();
    }
  }
  return {
    getSnapshot: () => picture,
    subscribe(listener: Listener) {
      if (listeners.size >= 256) throw new Error("BROADCAST_CAPACITY");
      listeners.add(listener);
      if (listeners.size === 1 && !socket) open();
      return () => {
        if (!listeners.delete(listener) || listeners.size) return;
        disconnect();
        retries = 0;
      };
    },
  };
}
