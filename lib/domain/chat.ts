/** What the website, the app and the server agree on about Social chat. */

export const CHAT_COMMAND_DOMAIN = "tngo-chat-command-v2\0";
export const CHAT_KINDS = ["dm", "squad", "team", "public"] as const;
export type ChatKind = (typeof CHAT_KINDS)[number];
/** Invitation keys a device keeps ready on the server, and when to add more. */
export const CHAT_KEY_PACKAGES = 20;
export const CHAT_KEY_PACKAGES_LOW = 8;
export const CHAT_MAX_DEVICES = 200;
export const CHAT_MAX_MEMBERS = 26;
/** The suite number written into every key and message: 0x0020, ML-KEM-768 with
 * X25519 and ML-DSA-44. The server turns away anything else as well. */
export const CHAT_SUITE = [0x00, 0x20] as const;

export type ChatDevice = { profile: string; device: string };
/** What a chat is, exactly as it is signed into the encrypted group. */
export type ChatIdentity = {
  chat: string;
  generation: number;
  kind: ChatKind;
  owner: string;
};
export type ChatEntry = { seq: number; kind: "change" | "message"; from: string; body: string };
export type ChatLogView = {
  open: boolean;
  epoch: number;
  devices: string[];
  enterable: boolean;
  after: number | null;
  entries: ChatEntry[];
  welcome: string | null;
  gap: boolean;
  received: Record<string, number>;
  more: boolean;
};
export type ChatDetails = {
  id: string;
  name: string;
  kind: ChatKind;
  eventId: string | null;
  owner: string;
  generation: number;
  members: { id: string; name: string }[];
  /** Every device that may be in the chat right now. */
  devices: ChatDevice[];
};
export type ChatView = ChatDetails & { log: ChatLogView; previous: ChatLogView | null };
export type OwnDevice = {
  id: string;
  label: string;
  createdAt: number;
  seenAt: number;
};
export type SignedChatCommand = { device: string; signed: string; signature: string };

export function chatIdentity(chat: ChatDetails): ChatIdentity {
  return { chat: chat.id, generation: chat.generation, kind: chat.kind, owner: chat.owner };
}
