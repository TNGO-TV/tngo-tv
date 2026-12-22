import type { TriggerWebEnvironment } from "./trigger-web-auth";
const encoder = new TextEncoder();
const SESSION_TTL = 30 * 24 * 60 * 60_000;
/** How long one request may hold the right to renew a session before another may try. */
const LEASE_TTL = 20_000;
function b64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}
function unb64(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("Invalid private state encoding");
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
/** Private binding only: encrypted record per object, atomic take and expiration alarm. No public Worker route. */
export class TriggerAuthState {
  private ctx: DurableObjectState;
  private env: TriggerWebEnvironment;
  constructor(ctx: DurableObjectState, env: TriggerWebEnvironment) {
    this.ctx = ctx;
    this.env = env;
  }
  async key() {
    if ((this.env.TRIGGER_SESSION_SECRET?.length ?? 0) < 32)
      throw new Error("State encryption unavailable");
    const raw = await crypto.subtle.digest(
      "SHA-256",
      encoder.encode(`tngo-auth-state-v1:${this.env.TRIGGER_SESSION_SECRET}`),
    );
    return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  }
  async fetch(request: Request) {
    if (new URL(request.url).pathname !== "/record") return new Response(null, { status: 404 });
    if (request.method === "DELETE") {
      await this.ctx.storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    if (request.method === "PUT") {
      const { value, expiresAt } = (await request.json()) as { value: unknown; expiresAt: number };
      if (
        !Number.isSafeInteger(expiresAt) ||
        expiresAt <= Date.now() ||
        expiresAt > Date.now() + SESSION_TTL ||
        JSON.stringify(value).length > 40_000
      )
        return new Response(null, { status: 400 });
      const nonce = crypto.getRandomValues(new Uint8Array(12));
      const data = new Uint8Array(
        await crypto.subtle.encrypt(
          { name: "AES-GCM", iv: nonce, additionalData: encoder.encode(this.ctx.id.toString()) },
          await this.key(),
          encoder.encode(JSON.stringify(value)),
        ),
      );
      await this.ctx.storage.put("record", { expiresAt, nonce: b64(nonce), data: b64(data) });
      await this.ctx.storage.delete("lease");
      await this.ctx.storage.setAlarm(expiresAt);
      return new Response(null, { status: 204 });
    }
    // One renewal at a time: the issuer retires a refresh token when it is used, so two requests that
    // renew together would sign the member out.
    if (request.method === "PATCH") {
      const taken = await this.ctx.storage.transaction(async (txn) => {
        if (!(await txn.get("record"))) return null;
        if (((await txn.get<number>("lease")) ?? 0) > Date.now()) return false;
        await txn.put("lease", Date.now() + LEASE_TTL);
        return true;
      });
      return new Response(null, { status: taken === null ? 404 : taken ? 204 : 409 });
    }
    if (!["GET", "POST"].includes(request.method)) return new Response(null, { status: 405 });
    const record = await this.ctx.storage.transaction(async (txn) => {
      const value = await txn.get<{ expiresAt: number; nonce: string; data: string }>("record");
      if (request.method === "POST" || (value && value.expiresAt <= Date.now()))
        await txn.delete("record");
      return value;
    });
    if (!record || record.expiresAt <= Date.now()) return new Response(null, { status: 404 });
    const plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: unb64(record.nonce),
        additionalData: encoder.encode(this.ctx.id.toString()),
      },
      await this.key(),
      unb64(record.data),
    );
    return new Response(new TextDecoder().decode(plain), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}
