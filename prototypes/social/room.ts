/** Isolated transport experiment. Not imported by the production Worker.
 * The harness supplies a random local-only credential; no member auth is simulated as proof of personhood.
 * Only a trusted publisher may deliver already-approved events. Clients are read-only.
 */
import { DurableObject } from "cloudflare:workers";
interface PrototypeEnv { ROOMS: DurableObjectNamespace<PrototypeRoom>; LOCAL_PROTOTYPE_ONLY?: string; PROTOTYPE_KEY?: string; PROTOTYPE_PUBLISH_KEY?: string }
type Event = { seq: number; id: string; kind: string; target: string | null; body: string | null };
export class PrototypeRoom extends DurableObject<PrototypeEnv> {
  constructor(ctx: DurableObjectState, env: PrototypeEnv) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS events (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL CHECK(kind IN ('message','removed')),target TEXT,body TEXT)`);
  }
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.searchParams.has("history")) {
      const after = Number(url.searchParams.get("after") ?? 0);
      if (!Number.isSafeInteger(after) || after < 0) return new Response("Invalid cursor", { status: 400 });
      const events = this.ctx.storage.sql.exec<Event>("SELECT * FROM events WHERE seq>? ORDER BY seq LIMIT 100", after).toArray();
      return Response.json({ events, next: events.at(-1)?.seq ?? after }, { headers: { "cache-control": "no-store" } });
    }
    if (request.method === "GET" && request.headers.get("upgrade") === "websocket") {
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server);
      return new Response(null, { status: 101, webSocket: client });
    }
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    if (request.headers.get("x-prototype-publisher") !== "approved") return new Response("Publisher required", { status: 403 });
    const text = await request.text();
    if (text.length > 2048) return new Response("Too large", { status: 413 });
    let data: { id?: unknown; kind?: unknown; target?: unknown; body?: unknown };
    try { data = JSON.parse(text); } catch { return new Response("Invalid JSON", { status: 400 }); }
    if (!data || typeof data !== "object" || typeof data.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(data.id)
      || !["message", "removed"].includes(String(data.kind))) return new Response("Invalid event", { status: 400 });
    const kind = data.kind as string;
    const target = kind === "removed" && typeof data.target === "string" ? data.target : null;
    const body = kind === "message" && typeof data.body === "string" ? data.body.trim() : null;
    if ((kind === "message" && (!body || body.length > 500)) || (kind === "removed" && (!target || target.length > 80))) return new Response("Invalid content", { status: 400 });
    const existing = this.ctx.storage.sql.exec<Event>("SELECT * FROM events WHERE id=?", data.id).toArray()[0];
    if (existing) {
      // A removed message can never regain its original body through a retry.
      if (existing.kind !== kind || existing.target !== target || (existing.body !== null && existing.body !== body)) return new Response("Conflicting event", { status: 409 });
      return Response.json({ event: existing, duplicate: true });
    }
    if (kind === "removed" && !this.ctx.storage.sql.exec("SELECT id FROM events WHERE id=? AND kind='message'", target).toArray().length) return new Response("Message missing", { status: 404 });
    let event!: Event;
    this.ctx.storage.transactionSync(() => {
      if (kind === "removed") this.ctx.storage.sql.exec("UPDATE events SET body=NULL WHERE id=?", target);
      event = this.ctx.storage.sql.exec<Event>("INSERT INTO events(id,kind,target,body) VALUES (?,?,?,?) RETURNING *", data.id as string, kind, target, body).one();
    });
    const encoded = JSON.stringify(event);
    for (const client of this.ctx.getWebSockets()) {
      try { client.send(encoded); } catch { client.close(1011, "Reconnect and recover history"); }
    }
    return Response.json({ event, duplicate: false });
  }
  webSocketMessage(socket: WebSocket) { socket.send(JSON.stringify({ error: "READ_ONLY_TRANSPORT" })); }
  webSocketClose(socket: WebSocket, code: number, reason: string) { socket.close(code, reason); }
}
const prototypeWorker = {
  async fetch(request: Request, env: PrototypeEnv): Promise<Response> {
    if (env.LOCAL_PROTOTYPE_ONLY !== "true" || !env.PROTOTYPE_KEY || new URL(request.url).hostname !== "prototype.local") return new Response("Prototype disabled", { status: 404 });
    const token = request.headers.get("authorization");
    const publisher = Boolean(env.PROTOTYPE_PUBLISH_KEY && token === `Bearer ${env.PROTOTYPE_PUBLISH_KEY}`);
    if (!publisher && token !== `Bearer ${env.PROTOTYPE_KEY}`) return new Response("Unauthorized", { status: 401 });
    if (request.method === "POST" && !publisher) return new Response("Publisher required", { status: 403 });
    const match = new URL(request.url).pathname.match(/^\/rooms\/([a-z0-9-]{1,64})$/);
    if (!match) return new Response("Not found", { status: 404 });
    const headers = new Headers(request.headers);
    headers.delete("x-prototype-publisher");
    if (publisher) headers.set("x-prototype-publisher", "approved");
    return env.ROOMS.getByName(match[1]).fetch(new Request(request, { headers }));
  },
};

export default prototypeWorker;
