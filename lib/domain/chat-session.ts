/** One device's running chat, the same for the website and the phone app: it
 * starts, keeps itself up to date, and tells the screens what to show. */
import type { OwnDevice } from "./chat";
import {
  ChatError,
  createChatClient,
  type ChatClient,
  type ChatCore,
  type ChatRequest,
  type ChatStore,
  type ChatSummary,
} from "./chat-client";

export type ChatSession = {
  /** off: not started here. unavailable: chat is switched off on the server.
   * revoked: this device was switched off from another one. */
  phase: "off" | "starting" | "ready" | "failed" | "revoked" | "unavailable";
  /** Why it failed, a ChatError code. */
  error: string;
  /** The last sync didn't reach the server. Messages wait here meanwhile. */
  offline: boolean;
  chats: ChatSummary[];
  devices: OwnDevice[];
  /** This device, among them. */
  device: string;
  /** The person's own profile, as the server knows it. */
  profile: string;
  /** Goes up whenever something may have changed, so screens read again. */
  version: number;
};
export const EMPTY_CHAT_SESSION: ChatSession = {
  phase: "off",
  error: "",
  offline: false,
  chats: [],
  devices: [],
  device: "",
  profile: "",
  version: 0,
};
/** What differs between a browser and a phone. */
export type ChatHost = {
  /** With no input: whether chat is on, and who is signed in. */
  request: (input?: Record<string, unknown>) => ReturnType<ChatRequest>;
  open: (accountId: string) => Promise<ChatStore & { close: () => void }>;
  erase: (accountId: string) => Promise<void>;
  core: () => Promise<ChatCore>;
  /** What people recognise this device by in their list of devices. */
  label: () => string;
  randomId: () => string;
  /** The account whose chats are already on this device, if known without asking
   * the server. They then open at once, also without a connection. */
  account?: () => Promise<string | null>;
  /** Whether someone can see the screen right now. */
  visible: () => boolean;
  /** Broadcast revocation or local erasure to sibling tabs in the same browser (04/C13). */
  notifySummary?: (accountId: string) => void;
  notifyInvalidated?: (accountId: string, reason: "revoked" | "erased") => void;
};

/** Kept with the chats once the server knows this device: whose they are. */
const ENROLLED = "enrolled";
const codeOf = (error: unknown) =>
  error instanceof ChatError
    ? error.code
    : typeof (error as { code?: unknown })?.code === "string"
      ? (error as { code: string }).code
      : "CHAT_UNAVAILABLE";

export function createChatSession(host: ChatHost) {
  let state = EMPTY_CHAT_SESSION,
    client: ChatClient | null = null,
    close = () => {},
    accountId = "",
    /** Goes up when the chat here stops, so a start still under way gives up. */
    run = 0,
    starting: Promise<void> | null = null,
    syncing: Promise<void> | null = null,
    again = false;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function scheduleExpiry() {
    clearTimeout(timer);
    const deadline = state.chats.reduce(
      (at, chat) => Math.min(at, chat.nextExpiry ?? Infinity),
      Infinity,
    );
    if (!Number.isFinite(deadline)) return;
    timer = setTimeout(
      () => {
        // Redact immediately even if an offline sync holds the storage lock.
        const cutoff = Date.now();
        show({
          chats: state.chats.map((chat) =>
            (chat.nextExpiry ?? Infinity) <= cutoff
              ? { ...chat, preview: "", unread: 0, nextExpiry: undefined }
              : chat,
          ),
        });
        void sweep();
      },
      Math.max(0, deadline - Date.now()),
    );
  }
  async function sweep() {
    const active = client;
    if (!active) return;
    const chats = await active.chats().catch(() => null);
    if (chats && client === active) show({ chats });
  }
  const show = (change: Partial<ChatSession>) => {
    state = { ...state, ...change, version: state.version + 1 };
    if (change.chats) scheduleExpiry();
    for (const listener of listeners) listener();
  };
  const replaceState = (next: Partial<ChatSession>) => {
    state = { ...EMPTY_CHAT_SESSION, ...next, version: state.version + 1 };
    for (const listener of listeners) listener();
  };
  function stop() {
    clearTimeout(timer);
    run++;
    starting = null;
    client?.close();
    client = null;
    close();
    close = () => {};
  }
  function revokeLocally(broadcast = true) {
    const affected = accountId;
    stop();
    replaceState({ phase: "revoked" });
    if (broadcast && affected) host.notifyInvalidated?.(affected, "revoked");
  }

  /** Sets this device up on first use, or picks up where it was. */
  function start(): Promise<void> {
    if (client || state.phase === "revoked") return Promise.resolve();
    if (starting) return starting;
    const mine = ++run;
    const current = () => mine === run;
    const attempt = (async () => {
      let next: ChatClient | null = null;
      show({ phase: "starting", error: "" });
      try {
        let known = (await host.account?.()) ?? null,
          store: Awaited<ReturnType<ChatHost["open"]>> | null = null,
          profile = "";
        if (known) {
          store = await host.open(known);
          const enrolled = await store.read(ENROLLED);
          if (enrolled) profile = new TextDecoder().decode(enrolled);
          else store.close();
        }
        const resuming = !!profile;
        if (!store || !resuming) {
          const capability = await host.request();
          if (!current()) return;
          if (capability.enabled !== true) return replaceState({ phase: "unavailable" });
          known = String(capability.accountId);
          profile = String(capability.profileId);
          store = await host.open(known);
        }
        if (!current()) return store.close();
        accountId = known!;
        close = store.close;
        next = createChatClient({
          profile,
          label: host.label(),
          core: await host.core(),
          store,
          request: host.request,
          randomId: host.randomId,
        });
        const device = resuming ? await next.resume() : await next.enroll();
        if (!resuming && host.account)
          await store.commit(new Map([[ENROLLED, new TextEncoder().encode(profile)]]));
        const chats = await next.chats();
        if (!current()) return next.close();
        client = next;
        show({ phase: "ready", device, profile, chats });
        await sync();
      } catch (error) {
        if (!current()) return next?.close();
        const errCode = codeOf(error);
        if (errCode === "CHAT_DEVICE_REVOKED" || errCode === "CHAT_DEVICE_REQUIRED") {
          revokeLocally(true);
          return;
        }
        close();
        close = () => {};
        replaceState({ phase: "failed", error: errCode });
      }
    })();
    starting = attempt.finally(() => {
      if (current()) starting = null;
    });
    return starting;
  }

  /** Sends what is waiting and takes in what is new. */
  function sync(): Promise<void> {
    again = !!syncing;
    syncing ??= (async () => {
      do {
        again = false;
        const active = client;
        if (!active) return;
        try {
          await active.sync();
          const chats = await active.chats();
          if (client === active) show({ offline: false, chats, devices: active.devices() });
        } catch (error) {
          if (client !== active) continue;
          const errCode = codeOf(error);
          if (errCode === "CHAT_DEVICE_REQUIRED" || errCode === "CHAT_DEVICE_REVOKED") {
            revokeLocally(true);
            return;
          }
          if (errCode === "CHAT_CORE_RESET") {
            // 04/C12: Discard uncommitted in-memory state; next start() reloads cleanly from durable store.
            stop();
            show({ phase: "failed", error: "CHAT_CORE_RESET", offline: false });
            return;
          }
          const chats = await active.chats().catch(() => state.chats);
          if (client === active) show({ offline: true, chats });
        }
      } while (again);
    })().finally(() => (syncing = null));
    return syncing;
  }

  /** Does something with the chats and shows the result. */
  async function act<T>(action: (chat: ChatClient) => Promise<T>): Promise<T> {
    if (!client) throw new ChatError("CHAT_UNAVAILABLE");
    const active = client;
    try {
      const result = await action(active);
      if (client !== active) throw new ChatError("CHAT_CLOSED");
      return result;
    } catch (error) {
      if (client === active) {
        const errCode = codeOf(error);
        if (errCode === "CHAT_DEVICE_REQUIRED" || errCode === "CHAT_DEVICE_REVOKED") {
          revokeLocally(true);
        } else if (errCode === "CHAT_CORE_RESET") {
          stop();
          show({ phase: "failed", error: "CHAT_CORE_RESET", offline: false });
        }
      }
      throw error;
    } finally {
      if (client === active) {
        const chats = await active.chats().catch(() => state.chats);
        if (client === active) {
          show({ chats, devices: active.devices() });
          if (accountId) host.notifySummary?.(accountId);
        }
      }
    }
  }

  return {
    snapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    running: () => client !== null,
    account: () => accountId,
    start,
    sync,
    act,
    /** Refreshes local previews/unread counts on visibility changes so expired timers clear immediately (04/C2). */
    sweep,
    /** Invalidates this tab immediately when another tab revokes or erases local storage (04/C13). */
    invalidate(reason: "revoked" | "erased") {
      if (reason === "revoked") {
        revokeLocally(false);
        return;
      }
      stop();
      accountId = "";
      replaceState({ phase: "off" });
    },
    /** A chat's newest messages. Seeing them marks them as read only when visibly focused. */
    async read(chatId: string, pages: number, options?: { acknowledge?: boolean }) {
      if (!client) return null;
      const active = client;
      const history = await active.history(chatId, pages);
      if (active !== client) return null;
      const unread = state.chats.find((chat) => chat.id === chatId)?.unread;
      const shouldAcknowledge =
        options?.acknowledge !== undefined ? options.acknowledge : host.visible();
      if (unread && shouldAcknowledge && host.visible()) await act((chat) => chat.read(chatId));
      if (active !== client) return null;
      const cutoff = Date.now();
      return {
        ...history,
        items: history.items.filter((item) => item.expiresAt === null || item.expiresAt > cutoff),
      };
    },
    /** Lets go of everything in memory. What is stored stays. */
    leave() {
      stop();
      accountId = "";
      replaceState({ phase: "off" });
    },
    /** Erases the keys and messages here and starts again as a new device. */
    async reset() {
      const account = accountId || String((await host.request()).accountId);
      stop();
      replaceState({ phase: "off" });
      if (account) host.notifyInvalidated?.(account, "erased");
      await syncing?.catch(() => {});
      await host.erase(account);
      accountId = "";
      await start();
    },
  };
}
export type ChatSessionHandle = ReturnType<typeof createChatSession>;
