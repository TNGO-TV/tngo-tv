import { AppError } from "./contracts.ts";
import { object } from "./site-data.ts";
import { parseSocialDetail, socialId, type SocialFlare } from "./social-data.ts";

function bounded(value: unknown, max: number) {
  if (typeof value !== "string" || value.length > max) throw new AppError("INVALID_RESPONSE");
  return value;
}
function count(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new AppError("INVALID_RESPONSE");
  return value;
}
export type MessagePeer = { id: string; name: string; type: string };
export type NativeMessage = {
  id: string;
  sequence: number;
  senderId: string;
  body: string;
  createdAt: string;
  sharedFlare: boolean;
  flare: SocialFlare | null;
};
export function messagePeer(value: unknown): MessagePeer {
  const p = object(value);
  if (!["viewer", "brand", "creator", "instructor"].includes(String(p.type)))
    throw new AppError("INVALID_RESPONSE");
  return { id: socialId(p.id), name: bounded(p.name, 80), type: String(p.type) };
}
export function nativeMessage(value: unknown): NativeMessage {
  const m = object(value),
    sequence = count(m.sequence),
    createdAt = bounded(m.createdAt, 64);
  if (!sequence || !Number.isFinite(Date.parse(createdAt)) || typeof m.sharedFlare !== "boolean")
    throw new AppError("INVALID_RESPONSE");
  return {
    id: socialId(m.id),
    sequence,
    senderId: socialId(m.senderId),
    body: bounded(m.body, 2000),
    createdAt,
    sharedFlare: m.sharedFlare,
    flare: m.flare == null ? null : parseSocialDetail({ flare: m.flare }),
  };
}
export const parseMessageSent = (value: unknown) => nativeMessage(object(value).message);
export function parseMessageInbox(value: unknown) {
  const data = object(value);
  if (
    !Array.isArray(data.contacts) ||
    data.contacts.length > 100 ||
    !Array.isArray(data.conversations) ||
    data.conversations.length > 50
  )
    throw new AppError("INVALID_RESPONSE");
  const contacts = data.contacts.map(messagePeer),
    conversations = data.conversations.map((value) => {
      const c = object(value);
      return {
        id: socialId(c.id),
        peer: messagePeer({ ...c, id: c.profile_id }),
        messageId: c.message_id == null ? undefined : socialId(c.message_id),
        preview: c.preview == null ? "" : bounded(c.preview, 2000),
        unread: count(c.unread),
      };
    });
  if (
    new Set(contacts.map((p) => p.id)).size !== contacts.length ||
    new Set(conversations.map((c) => c.id)).size !== conversations.length
  )
    throw new AppError("INVALID_RESPONSE");
  return { contacts, conversations, unread: count(data.unread) };
}
export function parseMessageHistory(value: unknown) {
  const data = object(value);
  if (!Array.isArray(data.items) || data.items.length > 50 || typeof data.muted !== "boolean")
    throw new AppError("INVALID_RESPONSE");
  const items = data.items.map(nativeMessage);
  if (
    new Set(items.map((m) => m.id)).size !== items.length ||
    items.some((m, i) => i > 0 && m.sequence <= items[i - 1].sequence)
  )
    throw new AppError("INVALID_RESPONSE");
  const next = data.next == null ? null : count(data.next);
  if (next !== null && (!next || !items.length || next !== items[0].sequence))
    throw new AppError("INVALID_RESPONSE");
  return { profile: messagePeer(data.profile), items, muted: data.muted, next };
}

/** Separate, exact-route bearer client. The existing Social transport allowlist
 * is unchanged. No cookies, Origin forgery, redirects or automatic write replay. */
export function createE2eeTransport(
  token: () => Promise<string | null>,
  send: typeof fetch = fetch,
  origin = "https://tngo.tv",
) {
  if (origin !== "https://tngo.tv") throw new AppError("FORBIDDEN");
  let generation = 0;
  const active = new Set<AbortController>();
  return {
    clear() {
      generation++;
      for (const c of active) c.abort();
      active.clear();
    },
    async request(input?: Record<string, unknown>): Promise<Record<string, unknown>> {
      const current = generation,
        controller = new AbortController();
      active.add(controller);
      try {
        const bearer = await token();
        if (!bearer || current !== generation || controller.signal.aborted)
          throw new AppError("AUTH_REQUIRED");
        const response = await send(origin + "/api/social/e2ee", {
          method: input ? "POST" : "GET",
          credentials: "omit",
          redirect: "error",
          signal: controller.signal,
          headers: {
            Authorization: "Bearer " + bearer,
            ...(input ? { "Content-Type": "application/json" } : {}),
          },
          ...(input ? { body: JSON.stringify(input) } : {}),
        });
        if (current !== generation || controller.signal.aborted)
          throw new AppError("AUTH_REQUIRED");
        if (!response.ok)
          throw new AppError(
            response.status === 401
              ? "AUTH_REQUIRED"
              : response.status === 409
                ? "CONFLICT"
                : "UNAVAILABLE",
          );
        const text = await response.text();
        if (text.length > 2_000_000) throw new AppError("INVALID_RESPONSE");
        const result = object(JSON.parse(text));
        if (current !== generation) throw new AppError("AUTH_REQUIRED");
        return result;
      } finally {
        active.delete(controller);
      }
    },
  };
}
