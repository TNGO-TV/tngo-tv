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
      const token = request.headers.get("x-trigger-lease");
      if (token !== null) {
        // An issuer refusal ends only the session owned by this still-current renewal.
        const removed = await this.ctx.storage.transaction(async (txn) => {
          const lease = await txn.get<{ token: string; until: number } | number>("lease");
          if (
            !lease ||
            typeof lease !== "object" ||
            lease.token !== token ||
            lease.until <= Date.now()
          )
            return false;
          await txn.delete("record");
          await txn.delete("lease");
          return true;
        });
        return new Response(null, { status: removed ? 204 : 409 });
      }
      await this.ctx.storage.deleteAll();
      return new Response(null, { status: 204 });
    }
    if (request.method === "PUT") {
      const { value, expiresAt, leaseToken } = (await request.json()) as {
        value: unknown;
        expiresAt: number;
        leaseToken?: string;
      };
      if (
        !Number.isSafeInteger(expiresAt) ||
        expiresAt <= Date.now() ||
        expiresAt > Date.now() + SESSION_TTL ||
        JSON.stringify(value).length > 40_000 ||
        (leaseToken !== undefined && (typeof leaseToken !== "string" || !leaseToken))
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
      const encrypted = { expiresAt, nonce: b64(nonce), data: b64(data) };
      if (leaseToken !== undefined) {
        const committed = await this.ctx.storage.transaction(async (txn) => {
          const existing = await txn.get("record");
          const lease = await txn.get<{ token: string; until: number } | number>("lease");
          if (
            !existing ||
            !lease ||
            typeof lease !== "object" ||
            lease.token !== leaseToken ||
            lease.until <= Date.now()
          ) {
            return false;
          }
          await txn.put("record", encrypted);
          await txn.delete("lease");
          return true;
        });
        if (!committed) return new Response(null, { status: 409 });
        await this.ctx.storage.setAlarm(expiresAt);
        return new Response(null, { status: 204 });
      }
      await this.ctx.storage.put("record", encrypted);
      await this.ctx.storage.delete("lease");
      await this.ctx.storage.setAlarm(expiresAt);
      return new Response(null, { status: 204 });
    }
    // One renewal at a time: the issuer retires a refresh token when it is used, so two requests that
    // renew together would sign the member out.
    if (request.method === "PATCH") {
      const claimed = await this.ctx.storage.transaction(async (txn) => {
        if (!(await txn.get("record"))) return null;
        const lease = await txn.get<{ token: string; until: number } | number>("lease");
        const until = typeof lease === "number" ? lease : (lease?.until ?? 0);
        if (until > Date.now()) return false;
        const token = crypto.randomUUID();
        await txn.put("lease", { token, until: Date.now() + LEASE_TTL });
        return token;
      });
      if (claimed === null) return new Response(null, { status: 404 });
      if (claimed === false) return new Response(null, { status: 409 });
      return new Response(null, {
        status: 204,
        headers: { "x-trigger-lease": claimed },
      });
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
