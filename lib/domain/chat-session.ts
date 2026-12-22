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
};

/** Kept with the chats once the server knows this device: whose they are. */
const ENROLLED = "enrolled";
const codeOf = (error: unknown) => (error instanceof ChatError ? error.code : "CHAT_UNAVAILABLE");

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
  const show = (change: Partial<ChatSession>) => {
    state = { ...state, ...change, version: state.version + 1 };
    for (const listener of listeners) listener();
  };
  function stop() {
    run++;
    starting = null;
    client?.close();
    client = null;
    close();
    close = () => {};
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
          if (capability.enabled !== true) return show({ phase: "unavailable" });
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
        close();
        close = () => {};
        show(
          codeOf(error) === "CHAT_DEVICE_REVOKED"
            ? { phase: "revoked" }
            : { phase: "failed", error: codeOf(error) },
        );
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
          if (codeOf(error) === "CHAT_DEVICE_REQUIRED") {
            stop();
            return show({ phase: "revoked" });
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
      return await action(active);
    } finally {
      const chats = await active.chats().catch(() => state.chats);
      if (client === active) show({ chats, devices: active.devices() });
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
    /** A chat's newest messages. Seeing them marks them as read. */
    async read(chatId: string, pages: number) {
      if (!client) return null;
      const history = await client.history(chatId, pages);
      const unread = state.chats.find((chat) => chat.id === chatId)?.unread;
      if (unread && host.visible()) await act((chat) => chat.read(chatId));
      return history;
    },
    /** Lets go of everything in memory. What is stored stays. */
    leave() {
      stop();
      accountId = "";
      state = { ...EMPTY_CHAT_SESSION, version: state.version };
      show({});
    },
    /** Erases the keys and messages here and starts again as a new device. */
    async reset() {
      const account = accountId || String((await host.request()).accountId);
      stop();
      await syncing?.catch(() => {});
      await host.erase(account);
      state = { ...EMPTY_CHAT_SESSION, version: state.version };
      show({});
      await start();
    },
  };
}
export type ChatSessionHandle = ReturnType<typeof createChatSession>;
