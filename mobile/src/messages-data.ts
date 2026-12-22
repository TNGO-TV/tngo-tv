import { ChatError } from "../../lib/domain/chat-client.ts";
import { AppError } from "./contracts.ts";
import { object } from "./site-data.ts";
import { socialId } from "./social-data.ts";

export type MessagePeer = { id: string; name: string; type: string };
/** The people this member may start a chat with. */
export function parseMessageContacts(value: unknown): MessagePeer[] {
  const { contacts } = object(value);
  if (!Array.isArray(contacts) || contacts.length > 100) throw new AppError("INVALID_RESPONSE");
  const people = contacts.map((entry) => {
    const peer = object(entry);
    if (
      typeof peer.name !== "string" ||
      peer.name.length > 80 ||
      !["viewer", "brand", "creator", "instructor"].includes(String(peer.type))
    )
      throw new AppError("INVALID_RESPONSE");
    return { id: socialId(peer.id), name: peer.name, type: String(peer.type) };
  });
  if (new Set(people.map(({ id }) => id)).size !== people.length)
    throw new AppError("INVALID_RESPONSE");
  return people;
}

const CHAT_REQUEST_TIMEOUT_MS = 30_000;

/** Chat has its own route and its own sign-in token, apart from the Social
 * transport. No cookies, no redirects, and nothing is sent again by itself. */
export function createChatTransport(
  token: () => Promise<string | null>,
  send: typeof fetch = (input, init) => fetch(input, init),
  origin = "https://tngo.tv",
) {
  if (origin !== "https://tngo.tv") throw new AppError("FORBIDDEN");
  const active = new Set<AbortController>();
  return {
    /** Drops everything under way, for example on signing out. */
    clear() {
      for (const controller of active) controller.abort();
      active.clear();
    },
    async request(input?: Record<string, unknown>): Promise<Record<string, unknown>> {
      const controller = new AbortController();
      active.add(controller);
      const timeout = setTimeout(() => controller.abort(), CHAT_REQUEST_TIMEOUT_MS);
      try {
        const bearer = await token();
        if (!bearer || controller.signal.aborted) throw new ChatError("AUTH_REQUIRED");
        const response = await send(origin + "/api/social/chat", {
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
        const answer = object(JSON.parse(await response.text()));
        if (controller.signal.aborted) throw new ChatError("AUTH_REQUIRED");
        if (!response.ok)
          throw new ChatError(typeof answer.error === "string" ? answer.error : "CHAT_UNAVAILABLE");
        return answer;
      } catch (error) {
        throw error instanceof ChatError ? error : new ChatError("CHAT_UNAVAILABLE");
      } finally {
        clearTimeout(timeout);
        active.delete(controller);
      }
    },
  };
}
