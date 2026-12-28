/** The chat client the website and the phone app share.
 *
 * All encryption happens in the core (crypto/chat-core). This file decides what
 * to do and in which order, and keeps one promise throughout: new keys are
 * stored on the device before anything made with them is sent, and a received
 * message is stored before the server is told it arrived. */

import type {
  ChatDetails,
  ChatDevice,
  ChatEntry,
  ChatIdentity,
  ChatKind,
  ChatLogView,
  ChatView,
  OwnDevice,
} from "./chat";

/** One call into the encryption core. Pure: state in, state out. */
export type ChatCore = (input: Uint8Array) => Uint8Array | Promise<Uint8Array>;
/** Encrypted storage on this device. `commit` stores everything or nothing. */
export interface ChatStore {
  exclusive<T>(action: () => Promise<T>): Promise<T>;
  read(key: string): Promise<Uint8Array | null>;
  commit(changes: Map<string, Uint8Array | null>): Promise<void>;
}
export type ChatRequest = (input: Record<string, unknown>) => Promise<Record<string, unknown>>;
export type ChatTimer = "off" | "24h" | "7d";
export type ChatStatus = "waiting" | "sending" | "sent" | "delivered" | "received";
export type ChatItem = {
  id: string;
  kind: "text" | "notice";
  profile: string;
  body: string;
  at: number;
  expiresAt: number | null;
  /** Only our own messages: its number in the server's order. */
  seq?: number;
  generation?: number;
  status: ChatStatus;
};
export type ChatSummary = ChatDetails & {
  /** ready: can send. waiting: nobody else has opened chat yet, messages are
   * kept and sent later. confirm: a person you verified has a new device.
   * joining: this device is still being let in. closed: no longer a member. */
  state: "ready" | "waiting" | "confirm" | "joining" | "closed";
  nextExpiry?: number;
  preview: string;
  at: number;
  /** Messages from others since this chat was last opened. */
  unread: number;
  /** Profiles whose safety code was compared and still holds. */
  verified: string[];
  /** Profiles whose devices changed since the code was compared. */
  changed: string[];
};

type Trust = {
  devices: string[];
  ownDevices?: string[];
  rosterDigest?: string;
  verified: boolean;
  changed: boolean;
};
type Outgoing = {
  id: string;
  text: string;
  expiresAt?: number | null;
  sealed?: { body: string; epoch: number };
};
type PendingJoin = {
  generation: number;
  fromEpoch: number;
  epoch: number;
  members: ChatDevice[];
  returning: boolean;
  at: number;
};
type ChatRecord = {
  details: ChatDetails;
  /** The encryption this device is on. 0: not in yet. */
  generation: number;
  after: number;
  epoch: number;
  inGroup: ChatDevice[];
  renewedAt: number;
  /** This device made a change and hasn't seen it come back yet. */
  pending: boolean;
  /** Bounded pending external join persisted before commit so crash recovery reconciles safely. */
  pendingJoin?: PendingJoin | null;
  /** Monotonic delivery watermark applied across all history pages (04/C10). */
  deliveredSeq?: number;
  /** When this device last had to let itself back in, to notice a broken chat. */
  returns: number[];
  outbox: Outgoing[];
  pages: number;
  preview: string;
  at: number;
  unread: number;
  closed: boolean;
};
type Index = {
  version: 1;
  device: string;
  chats: Record<string, ChatRecord>;
  trust: Record<string, Trust>;
};
type GroupState = { epoch: number; members: ChatDevice[]; waiting: boolean };
type Result = {
  type: "message" | "change" | "removed" | "own" | "error";
  error?: string;
  from?: ChatDevice;
  by?: ChatDevice;
  added?: ChatDevice[];
  id?: string;
  text?: string;
};

/** Invitation keys a device keeps ready on the server, and when to add more. */
export const CHAT_KEY_PACKAGES = 20;
const CHAT_KEY_PACKAGES_LOW = 8;
export const CHAT_BODY_LIMIT = 2000;
const PAGE = 100;
const DAY = 24 * 60 * 60 * 1000;
const TIMERS: Record<ChatTimer, number | null> = { off: null, "24h": DAY, "7d": 7 * DAY };
/** Adding more at once would make one change too large to store. */
const ADD_AT_ONCE = 40;
const encoder = new TextEncoder(),
  decoder = new TextDecoder();
const NOTHING = new Uint8Array();

export class ChatError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

export function chatInput(device: Uint8Array, chat: Uint8Array, command: object) {
  const parts = [device, chat, encoder.encode(JSON.stringify(command))];
  const out = new Uint8Array(parts.reduce((size, part) => size + 4 + part.length, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const part of parts) {
    view.setUint32(at, part.length);
    out.set(part, at + 4);
    at += 4 + part.length;
  }
  return out;
}
export function chatOutput(output: Uint8Array) {
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
  const parts: Uint8Array[] = [];
  for (let at = 0, n = 0; n < 3; n++) {
    const length = view.getUint32(at);
    parts.push(output.slice(at + 4, at + 4 + length));
    at += 4 + length;
  }
  const result = JSON.parse(decoder.decode(parts[2])) as Record<string, unknown>;
  if (typeof result.error === "string") throw new ChatError("CORE_" + result.error.toUpperCase());
  return { device: parts[0], chat: parts[1], result };
}

/** What a chat is called on this person's screen. */
export function chatTitle(chat: ChatDetails, profile: string) {
  if (chat.kind !== "dm") return chat.name;
  return chat.members.find((member) => member.id !== profile)?.name ?? chat.name;
}
export function chatIdentity(chat: ChatDetails): ChatIdentity {
  return { chat: chat.id, generation: chat.generation, kind: chat.kind, owner: chat.owner };
}
const same = (a: ChatDevice, b: ChatDevice) => a.device === b.device && a.profile === b.profile;
const minus = (from: ChatDevice[], other: ChatDevice[]) =>
  from.filter((device) => !other.some((known) => same(known, device)));
const code = (error: unknown) =>
  error instanceof ChatError
    ? error.code
    : typeof (error as { code?: unknown })?.code === "string"
      ? (error as { code: string }).code
      : "";

export function createChatClient(options: {
  profile: string;
  label: string;
  core: ChatCore;
  store: ChatStore;
  request: ChatRequest;
  randomId: () => string;
  now?: () => number;
}) {
  const { profile, core, store, request, randomId } = options;
  const now = options.now ?? Date.now;
  let closed = false,
    ownDevices: OwnDevice[] = [];
  const check = () => {
    if (closed) throw new ChatError("CHAT_CLOSED");
  };

  // ---- Storage ----

  /** What one action has read and will write, stored together at the end of
   * each step. */
  class Work {
    private values = new Map<string, Uint8Array | null>();
    private dirty = new Set<string>();
    index!: Index;
    deadlines = new Map<string, number>();
    async read(key: string) {
      if (!this.values.has(key)) this.values.set(key, await store.read(key));
      return this.values.get(key) ?? NOTHING;
    }
    write(key: string, value: Uint8Array | null) {
      this.values.set(key, value);
      this.dirty.add(key);
    }
    async json<T>(key: string, fallback: T): Promise<T> {
      const value = await this.read(key);
      return value.length ? (JSON.parse(decoder.decode(value)) as T) : fallback;
    }
    writeJson(key: string, value: unknown) {
      this.write(key, encoder.encode(JSON.stringify(value)));
    }
    async save() {
      check();
      this.writeJson("index", this.index);
      const changes = new Map([...this.dirty].map((key) => [key, this.values.get(key) ?? null]));
      await store.commit(changes);
      this.dirty.clear();
    }
  }
  const work = <T>(action: (w: Work) => Promise<T>) =>
    store.exclusive(async () => {
      check();
      const w = new Work();
      w.index = await w.json<Index>("index", { version: 1, device: "", chats: {}, trust: {} });
      if (w.index.version !== 1) throw new ChatError("CHAT_STORAGE_INVALID");
      return action(w);
    });
  const groupKey = (chat: string, generation: number) => `group:${chat}.${generation}`;
  const pendingJoinKey = (chat: string, generation: number) => `pending-join:${chat}.${generation}`;
  const pageKey = (chat: string, page: number) => `history:${chat}:${page}`;

  async function call<T = Record<string, unknown>>(w: Work, command: object, group?: string) {
    let rawOutput: Uint8Array;
    try {
      rawOutput = await core(
        chatInput(await w.read("device"), group ? await w.read(group) : NOTHING, command),
      );
    } catch (error) {
      if (error instanceof ChatError) throw error;
      throw new ChatError("CHAT_CORE_RESET");
    }
    const output = chatOutput(rawOutput);
    w.write("device", output.device);
    if (group) w.write(group, output.chat.length ? output.chat : null);
    return output.result as T;
  }

  async function ask<T = Record<string, unknown>>(
    w: Work,
    action: string,
    payload: Record<string, unknown> = {},
    extra: Record<string, unknown> = {},
    deadline: number | null = null,
  ) {
    check();
    const signed = JSON.stringify({ device: w.index.device, at: now(), action, payload });
    // Signing reads the device's key and changes nothing.
    const { signature } = await call<{ signature: string }>(w, { do: "sign", text: signed });
    check();
    if (deadline !== null && now() >= deadline) throw new ChatError("CHAT_EXPIRED");
    const result = await request({ device: w.index.device, signed, signature, ...extra });
    check();
    return result as T;
  }

  // ---- History & Atomic Disappearing Expiry (04/C2) ----

  function outgoingExpiresAt(item: Outgoing): number | null {
    if (item.expiresAt !== undefined) return item.expiresAt;
    try {
      const parsed = JSON.parse(item.text) as { expiresAt?: unknown };
      return typeof parsed.expiresAt === "number" ? parsed.expiresAt : null;
    } catch {
      return null;
    }
  }

  async function sweepExpiredRecord(w: Work, chatId: string, record: ChatRecord, cutoff = now()) {
    let dirty = false;
    if (record.outbox.length) {
      const kept = record.outbox.filter((item) => {
        const exp = outgoingExpiresAt(item);
        return exp === null || exp > cutoff;
      });
      if (kept.length !== record.outbox.length) {
        record.outbox = kept;
        dirty = true;
      }
    }
    // Only the newest unread incoming items contribute to the badge.
    let incoming = 0;
    const expiredIndices: number[] = [];
    let deadline = Infinity;
    let lastAliveBody: string | null = null;
    let anyExpiredPage = false;
    for (let page = 1; page <= record.pages; page++) {
      const list = await w.json<ChatItem[]>(pageKey(chatId, page), []);
      const alive: ChatItem[] = [];
      for (const item of list) {
        const expired = item.expiresAt !== null && item.expiresAt <= cutoff;
        if (record.unread && item.kind === "text" && item.profile !== profile) {
          if (expired) expiredIndices.push(incoming);
          incoming++;
        }
        if (expired) {
          anyExpiredPage = true;
          continue;
        }
        if (item.expiresAt !== null) deadline = Math.min(deadline, item.expiresAt);
        alive.push(item);
        lastAliveBody = item.body;
      }
      if (alive.length !== list.length) {
        w.writeJson(pageKey(chatId, page), alive);
        dirty = true;
      }
    }
    if (Number.isFinite(deadline)) w.deadlines.set(chatId, deadline);
    if (anyExpiredPage) {
      record.preview = lastAliveBody ?? "";
      if (record.unread)
        record.unread -= expiredIndices.filter((index) => index >= incoming - record.unread).length;
      dirty = true;
    }
    return dirty;
  }

  async function append(w: Work, chatId: string, items: ChatItem[]) {
    const record = w.index.chats[chatId];
    for (const item of items) {
      if (item.expiresAt !== null && item.expiresAt <= now()) continue;
      let page = Math.max(record.pages, 1);
      let list = await w.json<ChatItem[]>(pageKey(chatId, page), []);
      if (list.length >= PAGE) {
        page++;
        list = [];
      }
      record.pages = page;
      list.push(item);
      w.writeJson(pageKey(chatId, page), list);
      record.preview = item.body;
      record.at = item.at;
      if (item.kind === "text" && item.profile !== profile) record.unread++;
    }
  }
  async function patch(w: Work, chatId: string, id: string, change: Partial<ChatItem>) {
    const record = w.index.chats[chatId];
    for (let page = record.pages; page >= 1; page--) {
      const list = await w.json<ChatItem[]>(pageKey(chatId, page), []);
      const item = list.find((known) => known.id === id && known.profile === profile);
      if (!item) continue;
      Object.assign(item, change);
      w.writeJson(pageKey(chatId, page), list);
      return;
    }
  }
  const notice = (body: string, who = ""): ChatItem => ({
    id: randomId(),
    kind: "notice",
    profile: who,
    body,
    at: now(),
    expiresAt: null,
    status: "received",
  });

  // ---- Who is who ----

  /** Nobody else can read here yet, so messages wait. A public room doesn't
   * wait: people come and go there. */
  const alone = (record: ChatRecord) =>
    record.details.kind !== "public" &&
    !record.inGroup.some((device) => device.profile !== profile);

  const nameOf = (record: ChatRecord, who: string) =>
    who === profile
      ? "You"
      : (record.details.members.find((member) => member.id === who)?.name ?? "Someone");

  function sortedDevices(group: ChatDevice[], who: string) {
    return [...new Set(group.filter((d) => d.profile === who).map((d) => d.device))].sort();
  }

  function rosterDigest(group: ChatDevice[], selfProfile: string, peerProfile: string) {
    const own = sortedDevices(group, selfProfile).join(",");
    const peer = sortedDevices(group, peerProfile).join(",");
    return `${selfProfile}:${own}|${peerProfile}:${peer}`;
  }

  function trustStillMatchesRoster(trust: Trust | undefined, record: ChatRecord, who: string) {
    if (!trust?.verified || trust.changed) return false;
    const peerDevices = sortedDevices(record.inGroup, who);
    if (!peerDevices.length) return false;
    if (trust.rosterDigest) {
      return rosterDigest(record.inGroup, profile, who) === trust.rosterDigest;
    }
    const storedPeer = [...trust.devices].sort();
    if (
      storedPeer.length !== peerDevices.length ||
      storedPeer.some((d, i) => d !== peerDevices[i])
    ) {
      return false;
    }
    if (trust.ownDevices) {
      const own = sortedDevices(record.inGroup, profile);
      const storedOwn = [...trust.ownDevices].sort();
      if (storedOwn.length !== own.length || storedOwn.some((d, i) => d !== own[i])) return false;
    }
    return true;
  }

  /** Remembers everyone's devices and says so when one is new. */
  function meet(w: Work, record: ChatRecord, group: ChatDevice[]): ChatItem[] {
    // A public room is open to strangers, so it says nothing about who they are.
    if (record.details.kind === "public") return [];
    const notices: ChatItem[] = [];
    const ownNow = sortedDevices(group, profile);
    for (const who of new Set(group.map((device) => device.profile))) {
      const devices = sortedDevices(group, who);
      const known = (w.index.trust[who] ??= { devices: [], verified: false, changed: false });
      const fresh = devices.filter((device) => !known.devices.includes(device));
      if (fresh.length && known.devices.length) {
        notices.push(
          notice(
            who === profile
              ? "A new device was added to your account."
              : `${nameOf(record, who)} is using a new device.`,
            who,
          ),
        );
        if (known.verified) known.changed = true;
      }
      if (known.verified && who !== profile) {
        const expectedDigest = known.rosterDigest;
        if (expectedDigest && rosterDigest(group, profile, who) !== expectedDigest) {
          // If the peer's device set changed (removed/replaced), clear verified status.
          const peerSame =
            devices.length === known.devices.length &&
            [...known.devices].sort().every((d, i) => d === devices[i]);
          if (!peerSame && !fresh.length) {
            known.verified = false;
          } else if (known.ownDevices) {
            const ownSame =
              ownNow.length === known.ownDevices.length &&
              [...known.ownDevices].sort().every((d, i) => d === ownNow[i]);
            if (!ownSame) known.verified = false;
          }
        }
      }
      known.devices = [...new Set([...known.devices, ...fresh])];
    }
    return notices;
  }

  // ---- Joining and following a chat ----

  function forget(w: Work, record: ChatRecord) {
    if (record.pendingJoin)
      w.write(pendingJoinKey(record.details.id, record.pendingJoin.generation), null);
    if (record.generation) {
      w.write(groupKey(record.details.id, record.generation), null);
      w.write(pendingJoinKey(record.details.id, record.generation), null);
    }
    Object.assign(record, {
      generation: 0,
      deliveredSeq: 0,
      after: 0,
      epoch: 0,
      inGroup: [],
      pending: false,
      pendingJoin: null,
    });
    // What was sealed for the old keys has to be sealed again.
    for (const item of record.outbox) delete item.sealed;
  }

  function arrived(w: Work, record: ChatRecord, group: GroupState, after: number) {
    record.generation = record.details.generation;
    record.after = after;
    record.epoch = group.epoch;
    record.inGroup = group.members;
    record.pending = false;
    record.pendingJoin = null;
    record.renewedAt = 0;
    return meet(w, record, group.members);
  }

  /** Someone invited this device. */
  async function acceptWelcome(w: Work, record: ChatRecord, log: ChatLogView) {
    const chat = chatIdentity(record.details);
    try {
      const group = await call<GroupState>(
        w,
        { do: "join_welcome", welcome: log.welcome, chat },
        groupKey(chat.chat, chat.generation),
      );
      await append(w, chat.chat, arrived(w, record, group, log.after ?? 0));
      await w.save();
      return true;
    } catch (error) {
      if (!code(error).startsWith("CORE_")) throw error;
      // Made for keys this device no longer has. It can let itself in instead.
      return false;
    }
  }

  /** This device lets itself in: a second device, a public room, or a return
   * after too long away. Persists pending state BEFORE sending commit (04/C7). */
  async function enter(w: Work, record: ChatRecord) {
    const chat = chatIdentity(record.details),
      key = groupKey(chat.chat, chat.generation),
      stagingKey = pendingJoinKey(chat.chat, chat.generation);
    const returning = record.generation === chat.generation;
    for (let attempt = 0; attempt < 4; attempt++) {
      const { info } = await ask<{ info: string }>(w, "info", {
        chat: chat.chat,
        generation: chat.generation,
      });
      forget(w, record);
      w.write(stagingKey, null);
      const group = await call<
        GroupState & { commit: string; group_info: string; from_epoch: number }
      >(w, { do: "join_external", group_info: info, chat }, stagingKey);
      record.pendingJoin = {
        generation: chat.generation,
        fromEpoch: group.from_epoch,
        epoch: group.epoch,
        members: group.members,
        returning,
        at: now(),
      };
      // Persist staged MLS group state durably BEFORE sending external join commit to server.
      await w.save();
      try {
        const { seq } = await ask<{ seq: number }>(w, "change", {
          chat: chat.chat,
          generation: chat.generation,
          epoch: group.from_epoch,
          change: group.commit,
          info: group.group_info,
          welcome: null,
          added: [],
          removed: [],
          joining: true,
        });
        const stagedBytes = await w.read(stagingKey);
        w.write(key, stagedBytes.length ? stagedBytes : null);
        w.write(stagingKey, null);
        const notices = arrived(w, record, group, seq);
        record.renewedAt = now();
        if (returning) record.returns = [...record.returns, now()].slice(-5);
        await append(w, chat.chat, notices);
        await w.save();
        return true;
      } catch (error) {
        if (code(error) === "CHAT_MOVED_ON") {
          w.write(stagingKey, null);
          record.pendingJoin = null;
          await w.save();
          continue;
        }
        // Keep pendingJoin durable on ambiguous network/crash failure so next sync reconciles!
        throw error;
      }
    }
    return false;
  }

  /** Sets up the encryption of a new chat, or of one that moved to a new
   * generation. The first device to do so wins; the rest are invited. */
  async function open(w: Work, record: ChatRecord) {
    const chat = chatIdentity(record.details),
      key = groupKey(chat.chat, chat.generation);
    w.write(key, null);
    await call(w, { do: "create_chat", chat }, key);
    try {
      await makeChange(w, record, chat, key, 0, [{ profile, device: w.index.device }], {
        add: record.details.kind === "public" ? [] : record.details.devices,
        remove: [],
      });
      return true;
    } catch (error) {
      w.write(key, null);
      if (code(error) !== "CHAT_MOVED_ON") throw error;
      return false;
    }
  }

  /** Adds and removes devices and renews this device's keys, then takes it to
   * the server. Our own change counts once it comes back in the log. */
  async function makeChange(
    w: Work,
    record: ChatRecord,
    chat: ChatIdentity,
    key: string,
    epoch: number,
    inGroup: ChatDevice[],
    { add, remove }: { add: ChatDevice[]; remove: ChatDevice[] },
  ) {
    const wanted = minus(add, inGroup).slice(0, ADD_AT_ONCE);
    const place = { chat: chat.chat, generation: chat.generation };
    const { packages } = wanted.length
      ? await ask<{ packages: (ChatDevice & { key_package: string })[] }>(w, "claim", {
          ...place,
          devices: wanted.map(({ device }) => device),
        })
      : { packages: [] };
    // One device with unusable keys must not keep the others out.
    let usable = packages;
    let made: { commit: string; welcome: string | null; group_info: string } | undefined;
    while (!made) {
      try {
        made = await call(w, { do: "change", add: usable, remove }, key);
      } catch (error) {
        if (!usable.length || !["CORE_SUITE", "CORE_INVALID", "CORE_POLICY"].includes(code(error)))
          throw error;
        const good = [];
        for (const item of usable) {
          const before = await w.read(key),
            device = await w.read("device");
          try {
            await call(w, { do: "change", add: [item], remove: [] }, key);
            good.push(item);
          } catch {
            // Left out below.
          }
          w.write(key, before);
          w.write("device", device);
        }
        if (good.length === usable.length) throw error;
        usable = good;
      }
    }
    record.pending = true;
    await w.save();
    const { seq } = await ask<{ seq: number }>(w, "change", {
      ...place,
      epoch,
      change: made.commit,
      info: made.group_info,
      welcome: made.welcome,
      added: usable.map(({ device }) => device),
      removed: remove.map(({ device }) => device),
      joining: false,
    });
    // Nothing can have come before it at this stage except messages, which the
    // next read brings in order. Only a chat we just opened is read right here.
    if (epoch === 0 && seq === 1) {
      const out = await call<GroupState>(
        w,
        { do: "process", messages: [made.commit], gone: [] },
        key,
      );
      await append(w, chat.chat, arrived(w, record, out, seq));
    }
    record.renewedAt = now();
    await w.save();
  }

  function readText(result: Result, record: ChatRecord): ChatItem | null {
    try {
      const value = JSON.parse(result.text ?? "") as Record<string, unknown>;
      const { body, createdAt, expiresAt } = value;
      if (
        value.type !== "text" ||
        typeof body !== "string" ||
        !body.trim() ||
        body.length > CHAT_BODY_LIMIT ||
        !Number.isSafeInteger(createdAt) ||
        (expiresAt !== null &&
          (!Number.isSafeInteger(expiresAt) ||
            (expiresAt as number) <= (createdAt as number) ||
            (expiresAt as number) > (createdAt as number) + 7 * DAY))
      )
        return null;
      return {
        id: String(result.id),
        kind: "text",
        profile: result.from!.profile,
        body,
        // A sender's clock can't push a message into the future.
        at: Math.min(createdAt as number, now()),
        expiresAt: expiresAt as number | null,
        status: result.from!.profile === profile ? "sent" : "received",
      };
    } catch {
      return notice(`A message from ${nameOf(record, result.from?.profile ?? "")} can't be shown.`);
    }
  }

  /** Whether this device remembers sending a message. If not, its storage was
   * put back to an earlier moment, and using those keys again would be unsafe. */
  async function sentHere(w: Work, record: ChatRecord, id: string | null) {
    if (record.outbox.some((item) => item.id === id)) return true;
    for (let page = record.pages; page >= 1; page--) {
      const list = await w.json<ChatItem[]>(pageKey(record.details.id, page), []);
      if (list.some((item) => item.id === id)) return true;
    }
    return false;
  }

  /** Takes in what the server has for this chat. False: this device lost its
   * place and has to let itself back in. */
  async function follow(w: Work, record: ChatRecord, entries: ChatEntry[]) {
    if (!entries.length) return true;
    const id = record.details.id,
      key = groupKey(id, record.generation);
    const out = await call<GroupState & { active: boolean; results: Result[] }>(
      w,
      {
        do: "process",
        messages: entries.map((entry) => entry.body),
        gone: minus(record.inGroup, record.details.devices),
      },
      key,
    );
    const items: ChatItem[] = [];
    let lost = false,
      unreadable = 0;
    for (const [n, result] of out.results.entries()) {
      if (result.type === "message") {
        const item = readText(result, record);
        if (item) items.push(item);
      } else if (result.type === "removed") lost = true;
      else if (result.type === "own") {
        if (!(await sentHere(w, record, entries[n].id))) lost = true;
      } else if (result.type === "error") {
        // A change we can't follow leaves us behind; a message only costs itself.
        if (entries[n].kind === "change") lost = true;
        else unreadable++;
      }
    }
    if (unreadable && !lost)
      items.push(
        notice(
          unreadable === 1 ? "One message can't be opened." : "Some messages can't be opened.",
        ),
      );
    record.after = entries[entries.length - 1].seq;
    record.epoch = out.epoch;
    record.inGroup = out.members;
    record.pending = out.waiting;
    if (!lost) items.push(...meet(w, record, out.members));
    await append(w, id, items);
    await w.save();
    return !lost;
  }

  async function delivered(w: Work, record: ChatRecord, log: ChatLogView) {
    if (!record.pages) return;
    const others = record.inGroup.filter((device) => device.profile !== profile);
    if (!others.length) return;
    const reached = Math.min(...others.map(({ device }) => log.received[device] ?? 0));
    let changed = false;
    if (reached > (record.deliveredSeq ?? 0)) {
      record.deliveredSeq = reached;
      changed = true;
    }
    const watermark = record.deliveredSeq ?? reached;
    for (let page = record.pages; page >= Math.max(1, record.pages - 1); page--) {
      const list = await w.json<ChatItem[]>(pageKey(record.details.id, page), []);
      let pageChanged = false;
      for (const item of list)
        if (
          item.status === "sent" &&
          item.seq !== undefined &&
          (item.generation ?? 1) === record.generation &&
          item.seq <= watermark
        ) {
          item.status = "delivered";
          pageChanged = true;
        }
      if (pageChanged) {
        w.writeJson(pageKey(record.details.id, page), list);
        changed = true;
      }
    }
    if (changed) await w.save();
  }

  /** Brings the group in line with the server's member list and renews keys. */
  async function maintain(w: Work, record: ChatRecord) {
    const chat = chatIdentity(record.details),
      key = groupKey(chat.chat, chat.generation);
    const me = { profile, device: w.index.device };
    const gone = minus(record.inGroup, record.details.devices).filter((d) => !same(d, me));
    // People already in the chat let their own new devices in. New people are
    // added by the owner, whose right to do so every device checks.
    const missing =
      chat.kind !== "public" && chat.owner === profile
        ? minus(record.details.devices, record.inGroup).filter(
            (device) => !record.inGroup.some((known) => known.profile === device.profile),
          )
        : [];
    const due = now() - record.renewedAt > DAY;
    if (!gone.length && !missing.length && !due) return false;
    try {
      await makeChange(w, record, chat, key, record.epoch, record.inGroup, {
        add: missing,
        remove: gone,
      });
      return true;
    } catch (error) {
      // Someone else was first, or the answer was lost. Drop ours: if it did
      // count, this device notices and lets itself back in.
      await dropChange(w, record);
      if (code(error) !== "CHAT_MOVED_ON") throw error;
      return true;
    }
  }
  async function dropChange(w: Work, record: ChatRecord) {
    await call(w, { do: "discard" }, groupKey(record.details.id, record.generation));
    record.pending = false;
    await w.save();
  }

  const blockedBy = (w: Work, record: ChatRecord) =>
    record.details.kind === "public"
      ? []
      : record.details.members
          .map((member) => member.id)
          .filter((who) => w.index.trust[who]?.changed);

  /** Sends what is waiting, in order. Sweeps expired items BEFORE any transport (04/C2). */
  async function flush(w: Work, record: ChatRecord) {
    const chat = chatIdentity(record.details),
      key = groupKey(chat.chat, chat.generation);
    if (await sweepExpiredRecord(w, chat.chat, record)) await w.save();
    while (record.outbox.length) {
      const next = record.outbox[0];
      const exp = outgoingExpiresAt(next);
      if (exp !== null && exp <= now()) {
        record.outbox.shift();
        await sweepExpiredRecord(w, chat.chat, record);
        await w.save();
        continue;
      }
      if (record.generation !== chat.generation) return false;
      if (alone(record)) return false;
      if (blockedBy(w, record).length) return false;
      // Never seal a message for a device that shouldn't be there any more.
      if (minus(record.inGroup, record.details.devices).length) return true;
      if (!next.sealed) {
        const { message } = await call<{ message: string }>(
          w,
          { do: "encrypt", epoch: record.epoch, id: next.id, text: next.text },
          key,
        );
        next.sealed = { body: message, epoch: record.epoch };
        await w.save();
      }
      try {
        const { seq } = await ask<{ seq: number }>(
          w,
          "message",
          {
            chat: chat.chat,
            generation: chat.generation,
            epoch: next.sealed.epoch,
            id: next.id,
            body: next.sealed.body,
          },
          {},
          exp,
        );
        record.outbox.shift();
        await patch(w, chat.chat, next.id, { seq, generation: record.generation, status: "sent" });
        await w.save();
      } catch (error) {
        if (code(error) === "CHAT_EXPIRED" && exp !== null && exp <= now()) {
          await sweepExpiredRecord(w, chat.chat, record);
          await w.save();
          continue;
        }
        if (code(error) !== "CHAT_MOVED_ON") throw error;
        delete next.sealed;
        await w.save();
        return true;
      }
    }
    return false;
  }

  /** One round for one chat. True: there is more to do right away. */
  async function advance(w: Work, view: ChatView): Promise<boolean> {
    const { log, previous, ...details } = view;
    const record = (w.index.chats[view.id] ??= {
      details,
      generation: 0,
      after: 0,
      epoch: 0,
      inGroup: [],
      renewedAt: 0,
      pending: false,
      pendingJoin: null,
      deliveredSeq: 0,
      returns: [],
      outbox: [],
      pages: 0,
      preview: "",
      at: now(),
      unread: 0,
      closed: false,
    });
    if (record.details.kind !== details.kind || record.details.owner !== details.owner)
      throw new ChatError("CHAT_CHANGED_IDENTITY");
    record.details = details;
    if (record.closed) {
      record.closed = false;
      await w.save();
    }

    if (record.generation && record.generation !== details.generation) {
      if (previous?.entries.length && !previous.gap) {
        await follow(w, record, previous.entries);
        if (previous.more) return true;
      }
      forget(w, record);
      await w.save();
    }
    const me = w.index.device;
    const listed = details.devices.some((device) => device.device === me);
    if (!listed) return false;

    // 04/C7: Reconcile any persisted pending external join after an interruption.
    if (record.pendingJoin) {
      const pending = record.pendingJoin;
      const stagingKey = pendingJoinKey(view.id, pending.generation);
      const staged = await w.read(stagingKey);
      if (
        pending.generation === details.generation &&
        staged.length > 0 &&
        log.devices.includes(me) &&
        log.epoch >= pending.epoch
      ) {
        const key = groupKey(view.id, details.generation);
        w.write(key, staged);
        w.write(stagingKey, null);
        const notices = arrived(
          w,
          record,
          { epoch: pending.epoch, members: pending.members, waiting: false },
          log.after ?? 0,
        );
        record.renewedAt = now();
        if (pending.returning) record.returns = [...record.returns, now()].slice(-5);
        await append(w, view.id, notices);
        await w.save();
        return true;
      }
      // Pending join was never committed on the server (or generation moved on): discard cleanly.
      w.write(stagingKey, null);
      record.pendingJoin = null;
      await w.save();
    }

    if (!record.generation) {
      if (log.welcome && (await acceptWelcome(w, record, log))) return true;
      if (!log.open) {
        const mayOpen =
          details.kind === "public" || details.owner === profile || details.generation > 1;
        if (!mayOpen) return false;
        await open(w, record);
        return true;
      }
      const inside = details.devices.some(
        (device) => device.profile === profile && log.devices.includes(device.device),
      );
      if (log.enterable && (details.kind === "public" || details.owner === profile || inside))
        return enter(w, record);
      return false;
    }

    const lost =
      log.after === null || log.gap || log.behind || !(await follow(w, record, log.entries));
    if (lost) {
      if (log.gap)
        await append(w, view.id, [
          notice("This device was away too long to receive some messages."),
        ]);
      const recent = record.returns.filter((at) => at > now() - DAY / 24);
      if (recent.length >= 3) {
        // Coming back doesn't help, so the chat itself is broken: start afresh.
        record.returns = [];
        await w.save();
        await ask(w, "renew", { chat: view.id, generation: details.generation });
        return true;
      }
      return enter(w, record);
    }
    if (log.more) return true;
    await delivered(w, record, log);
    if (record.epoch !== log.epoch && log.entries.length === 0) {
      // The server is at a stage we never saw the change for.
      return enter(w, record);
    }
    if (record.pending) await dropChange(w, record);
    if (await maintain(w, record)) return true;
    // Another round after receiving something tells the server it arrived.
    return (await flush(w, record)) || log.entries.length > 0;
  }

  async function syncAll(w: Work, only?: string) {
    type Cursor = { joinedAt: number; chatId: string };
    type Page = {
      version?: number;
      chats: ChatView[];
      closed?: string[];
      unavailable?: string[];
      hasMore?: boolean;
      nextCursor?: Cursor | null;
      devices: OwnDevice[];
      packages: { ready: number; renewedAt: number };
    };
    let failure: unknown = null;
    const missing = new Set(Object.keys(w.index.chats).filter((id) => !w.index.chats[id].closed));
    let again = new Set<string>();
    let replenished = false;

    // Apply one bounded response at a time. A moving keyset is not a deletion
    // proof. Explicitly recheck missing conversations with the same access rules.
    async function scan(focus?: string[]) {
      const records = focus ? focus.map((id) => w.index.chats[id]) : Object.values(w.index.chats);
      const places = records
        .filter((record) => record?.generation)
        .slice(0, 2000)
        .map((record) => ({
          chat: record.details.id,
          generation: record.generation,
          after: record.after,
        }));
      const positioned = new Set(places.map((place) => place.chat));
      let cursor: Cursor | null = null;
      const seen = new Set<string>();
      for (;;) {
        const answer: Page = await ask(w, "sync", { version: 2, limit: 20, places, focus, cursor });
        ownDevices = answer.devices;
        if (focus && answer.version !== 2) throw new ChatError("CHAT_UNAVAILABLE");
        for (const id of answer.closed ?? []) {
          missing.delete(id);
          const record = w.index.chats[id];
          if (!record || record.closed) continue;
          forget(w, record);
          record.closed = true;
          await w.save();
        }
        for (const id of answer.unavailable ?? []) {
          missing.delete(id);
          failure ??= new ChatError("CHAT_UNAVAILABLE");
        }
        if (
          !replenished &&
          answer.packages &&
          (answer.packages.ready < CHAT_KEY_PACKAGES_LOW ||
            now() - answer.packages.renewedAt > 14 * DAY)
        ) {
          const packages = await call(w, keyPackages());
          await w.save();
          await ask(w, "packages", packages);
          replenished = true;
        }
        for (const chat of answer.chats) {
          if (seen.has(chat.id)) continue;
          seen.add(chat.id);
          if (!focus && w.index.chats[chat.id]?.generation && !positioned.has(chat.id)) continue;
          missing.delete(chat.id);
          try {
            if (await advance(w, chat)) again.add(chat.id);
          } catch (error) {
            check();
            if (
              ["CHAT_DEVICE_REVOKED", "CHAT_DEVICE_REQUIRED", "CHAT_CORE_RESET"].includes(
                code(error),
              )
            )
              throw error;
            failure ??= error;
            await reload(w);
          }
        }
        if (!answer.hasMore) return answer.version === 2;
        const next: Cursor | null | undefined = answer.nextCursor;
        if (
          !next ||
          !Number.isSafeInteger(next.joinedAt) ||
          !next.chatId ||
          (cursor &&
            (next.joinedAt > cursor.joinedAt ||
              (next.joinedAt === cursor.joinedAt && next.chatId >= cursor.chatId)))
        )
          throw new ChatError("CHAT_INVALID");
        cursor = next;
      }
    }
    async function focused(ids: string[]) {
      for (let i = 0; i < ids.length; i += 20) await scan(ids.slice(i, i + 20));
    }
    const versioned = await scan();
    if (versioned) await focused([...missing]);
    for (let round = 1; round < 12 && again.size; round++) {
      const ids = [...again].filter((id) => !only || id === only);
      again = new Set();
      if (versioned) await focused(ids);
      else await scan();
    }
    if (failure) throw failure;
  }
  async function reload(w: Work) {
    const fresh = new Work();
    fresh.index = await fresh.json<Index>("index", w.index);
    Object.assign(w, fresh);
  }
  const keyPackages = () => ({
    do: "key_packages",
    count: CHAT_KEY_PACKAGES,
    now: Math.floor(now() / 1000),
  });

  function summary(w: Work, record: ChatRecord): ChatSummary {
    const changed = blockedBy(w, record);
    return {
      ...record.details,
      state: record.closed
        ? "closed"
        : !record.generation
          ? record.details.owner === profile
            ? "waiting"
            : "joining"
          : changed.length
            ? "confirm"
            : alone(record)
              ? "waiting"
              : "ready",
      nextExpiry: w.deadlines.get(record.details.id),
      preview: record.preview,
      at: record.at,
      unread: record.unread,
      verified: record.details.members
        .map((member) => member.id)
        .filter((who) => trustStillMatchesRoster(w.index.trust[who], record, who)),
      changed,
    };
  }
  const known = (w: Work, chatId: string) => {
    const record = w.index.chats[chatId];
    if (!record) throw new ChatError("CHAT_UNKNOWN");
    return record;
  };
  async function adopt(w: Work, chat: ChatDetails) {
    await syncAll(w, chat.id);
    return summary(w, known(w, chat.id));
  }

  const client = {
    close() {
      closed = true;
    },
    /** Makes this device's keys on first use and makes it known to the server. */
    enroll: () =>
      work(async (w) => {
        const fresh = !(await w.read("device")).length;
        const device = await call<{ profile: string; device: string; public_key: string }>(
          w,
          fresh ? { do: "create_device", profile } : { do: "device" },
        );
        if (device.profile !== profile) throw new ChatError("CHAT_STORAGE_INVALID");
        w.index.device = device.device;
        const packages = await call(w, keyPackages());
        await w.save();
        await ask(
          w,
          "register",
          { profile, label: options.label, ...packages },
          { public_key: device.public_key },
        );
        return device.device;
      }),
    /** Picks up as this device, already known to the server, without asking it. */
    resume: () => work(async (w) => w.index.device),
    sync: () => work((w) => syncAll(w)),
    chats: () =>
      work(async (w) => {
        const cutoff = now();
        let swept = false;
        for (const [id, record] of Object.entries(w.index.chats)) {
          if (await sweepExpiredRecord(w, id, record, cutoff)) swept = true;
        }
        if (swept) await w.save();
        return Object.values(w.index.chats)
          .map((record) => summary(w, record))
          .sort((a, b) => b.at - a.at);
      }),
    /** The newest `pages` × 100 items of a chat, oldest first. */
    history: (chatId: string, pages = 1) =>
      work(async (w) => {
        const record = known(w, chatId),
          items: ChatItem[] = [];
        const cutoff = now();
        let dirty = await sweepExpiredRecord(w, chatId, record, cutoff);
        const first = Math.max(1, record.pages - pages + 1);
        const watermark = record.deliveredSeq ?? 0;
        for (let page = first; page <= record.pages; page++) {
          const list = await w.json<ChatItem[]>(pageKey(chatId, page), []);
          let pageDirty = false;
          for (const item of list) {
            if (
              watermark > 0 &&
              item.status === "sent" &&
              item.seq !== undefined &&
              (item.generation ?? 1) === record.generation &&
              item.seq <= watermark
            ) {
              item.status = "delivered";
              pageDirty = true;
            }
          }
          if (pageDirty) {
            w.writeJson(pageKey(chatId, page), list);
            dirty = true;
          }
          items.push(...list);
        }
        if (dirty) await w.save();
        return { items, more: first > 1 };
      }),
    create: (name: string, kind: ChatKind, members: string[], eventId: string | null) =>
      work(async (w) => {
        const { chat } = await ask<{ chat: ChatDetails }>(w, "create", {
          id: randomId(),
          name,
          kind,
          members,
          eventId,
        });
        return adopt(w, chat);
      }),
    join: (chatId: string) =>
      work(async (w) =>
        adopt(w, (await ask<{ chat: ChatDetails }>(w, "join", { chat: chatId })).chat),
      ),
    add: (chatId: string, who: string) =>
      work(async (w) =>
        adopt(w, (await ask<{ chat: ChatDetails }>(w, "add", { chat: chatId, profile: who })).chat),
      ),
    remove: (chatId: string, who: string) =>
      work(async (w) =>
        adopt(
          w,
          (await ask<{ chat: ChatDetails }>(w, "remove", { chat: chatId, profile: who })).chat,
        ),
      ),
    leave: (chatId: string) =>
      work(async (w) => {
        await ask(w, "remove", { chat: chatId });
        await syncAll(w);
      }),
    /** The chat is on screen, so nothing in it is new any more. */
    read: (chatId: string) =>
      work(async (w) => {
        const record = known(w, chatId);
        const swept = await sweepExpiredRecord(w, chatId, record);
        if (!record.unread && !swept) return;
        record.unread = 0;
        await w.save();
      }),
    /** Stores a message in line to be sent. It is never lost by a failure
     * after this: it goes out with the next sync. */
    write: (chatId: string, body: string, timer: ChatTimer = "off") =>
      work(async (w) => {
        const record = known(w, chatId),
          text = body.trim();
        if (!text || text.length > CHAT_BODY_LIMIT) throw new ChatError("CHAT_INVALID");
        if (record.closed) throw new ChatError("CHAT_MEMBERSHIP_REQUIRED");
        if (blockedBy(w, record).length) throw new ChatError("CHAT_CONFIRM_REQUIRED");
        await sweepExpiredRecord(w, chatId, record);
        if (record.outbox.length >= 100) throw new ChatError("CHAT_OUTBOX_FULL");
        const id = randomId(),
          at = now(),
          life = TIMERS[timer],
          expiresAt = life === null ? null : at + life;
        record.outbox.push({
          id,
          expiresAt,
          text: JSON.stringify({ type: "text", body: text, createdAt: at, expiresAt }),
        });
        const waiting = alone(record);
        await append(w, chatId, [
          {
            id,
            kind: "text",
            profile,
            body: text,
            at,
            expiresAt,
            status: waiting ? "waiting" : "sending",
          },
        ]);
        await w.save();
      }),
    rooms: () =>
      work((w) =>
        ask<{
          rooms: { id: string; name: string; eventId: string }[];
          events: { id: string; name: string }[];
        }>(w, "rooms"),
      ),
    devices: () => ownDevices,
    revoke: (device: string) =>
      work(async (w) => {
        await ask(w, "revoke", { device });
        if (device !== w.index.device) await syncAll(w);
      }),
    /** 60 digits to compare with someone in person or on a call. */
    safetyCode: (chatId: string, who: string) =>
      work(async (w) => {
        const record = known(w, chatId);
        const { code: digits } = await call<{ code: string }>(
          w,
          { do: "safety_code", profiles: [profile, who] },
          groupKey(chatId, record.generation),
        );
        return digits.match(/.{5}/g)!.join(" ");
      }),
    /** The codes matched. `shown` is the code that was on screen. */
    verify: (chatId: string, who: string, shown: string) =>
      work(async (w) => {
        const record = known(w, chatId);
        const { code: digits } = await call<{ code: string }>(
          w,
          { do: "safety_code", profiles: [profile, who] },
          groupKey(chatId, record.generation),
        );
        if (digits !== shown.replaceAll(" ", "")) throw new ChatError("CHAT_CODE_CHANGED");
        w.index.trust[who] = {
          devices: sortedDevices(record.inGroup, who),
          ownDevices: sortedDevices(record.inGroup, profile),
          rosterDigest: rosterDigest(record.inGroup, profile, who),
          verified: true,
          changed: false,
        };
        await w.save();
        await syncAll(w, chatId);
      }),
    /** Go on without comparing again. The person counts as not verified. */
    accept: (who: string) =>
      work(async (w) => {
        const trust = w.index.trust[who];
        if (trust) {
          Object.assign(trust, {
            verified: false,
            changed: false,
            ownDevices: undefined,
            rosterDigest: undefined,
          });
        }
        await w.save();
        await syncAll(w);
      }),
  };
  return {
    ...client,
    async send(...message: Parameters<typeof client.write>) {
      await client.write(...message);
      await work((w) => syncAll(w, message[0]));
    },
  };
}
export type ChatClient = ReturnType<typeof createChatClient>;
