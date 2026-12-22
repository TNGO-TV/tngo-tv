"use client";
/** The one chat connection of this browser tab, shared by every Social page. */
import { useEffect, useSyncExternalStore } from "react";
import type { OwnDevice } from "../domain/chat";
import {
  ChatError,
  createChatClient,
  type ChatClient,
  type ChatCore,
  type ChatSummary,
} from "../domain/chat-client";
import initCore, { exchange } from "./chat-core/core";
import { CHAT_CORE } from "./chat-core/release";
import { eraseBrowserChat, hasBrowserChat, openBrowserChat } from "./chat-store";

export type ChatSession = {
  /** off: not started here. unavailable: chat is switched off on the server.
   * revoked: this browser was switched off from another device. */
  phase: "off" | "starting" | "ready" | "failed" | "revoked" | "unavailable";
  /** Why it failed, a ChatError code. */
  error: string;
  /** The last sync didn't reach the server. Messages wait here meanwhile. */
  offline: boolean;
  chats: ChatSummary[];
  devices: OwnDevice[];
  /** This browser, among them. */
  device: string;
  /** Goes up whenever something may have changed, so screens read again. */
  version: number;
};
const EMPTY: ChatSession = {
  phase: "off",
  error: "",
  offline: false,
  chats: [],
  devices: [],
  device: "",
  version: 0,
};
const REQUEST_TIMEOUT_MS = 30_000;
const EVERY_MS = 4000;
const EVERY_QUIET_MS = 20_000;

let state = EMPTY,
  client: ChatClient | null = null,
  close = () => {},
  accountId = "",
  starting: Promise<void> | null = null,
  syncing: Promise<void> | null = null,
  again = false,
  watchers = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const show = (change: Partial<ChatSession>) => {
  state = { ...state, ...change, version: state.version + 1 };
  for (const listener of listeners) listener();
};
const codeOf = (error: unknown) => (error instanceof ChatError ? error.code : "CHAT_UNAVAILABLE");

async function request(input?: Record<string, unknown>) {
  const response = await fetch("/api/social/chat", {
    method: input ? "POST" : "GET",
    headers: input ? { "content-type": "application/json" } : undefined,
    body: input ? JSON.stringify(input) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const answer = (await response.json()) as Record<string, unknown>;
  if (!response.ok)
    throw new ChatError(typeof answer.error === "string" ? answer.error : "CHAT_UNAVAILABLE");
  return answer;
}

let core: Promise<ChatCore> | null = null;
/** Runs the encryption core only if it is exactly the one this page was built with. */
function loadCore() {
  core ??= (async () => {
    const response = await fetch(CHAT_CORE.path);
    if (!response.ok) throw new ChatError("CHAT_UNAVAILABLE");
    const file = await response.arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", file));
    const hash = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hash !== CHAT_CORE.sha256) throw new ChatError("CHAT_CORE_CHANGED");
    await initCore({ module_or_path: await WebAssembly.compile(file) });
    return exchange;
  })();
  core.catch(() => (core = null));
  return core;
}

/** What people recognise their browser by in the list of devices. */
function browserLabel() {
  const agent = navigator.userAgent;
  const find = (names: [RegExp, string][], other: string) =>
    names.find(([pattern]) => pattern.test(agent))?.[1] ?? other;
  const browser = find(
    [
      [/Edg\//, "Edge"],
      [/OPR\//, "Opera"],
      [/Firefox\//, "Firefox"],
      [/Chrome\//, "Chrome"],
      [/Safari\//, "Safari"],
    ],
    "Browser",
  );
  const system = find(
    [
      [/iPhone/, "iPhone"],
      [/iPad/, "iPad"],
      [/Android/, "Android"],
      [/Windows/, "Windows"],
      [/Mac OS X/, "Mac"],
      [/Linux/, "Linux"],
    ],
    "",
  );
  return system ? browser + " on " + system : browser;
}

/** Sets this browser up on first use, or picks up where it was. */
export function startChat() {
  if (client || state.phase === "revoked") return Promise.resolve();
  starting ??= (async () => {
    show({ phase: "starting", error: "" });
    try {
      const capability = await request();
      if (capability.enabled !== true) return show({ phase: "unavailable" });
      accountId = String(capability.accountId);
      const store = await openBrowserChat(accountId);
      close = store.close;
      const next = createChatClient({
        profile: String(capability.profileId),
        label: browserLabel(),
        core: await loadCore(),
        store,
        request,
        randomId: () => crypto.randomUUID(),
      });
      const device = await next.enroll();
      client = next;
      show({ phase: "ready", device, chats: await next.chats() });
      await syncChat();
    } catch (error) {
      close();
      show(
        codeOf(error) === "CHAT_DEVICE_REVOKED"
          ? { phase: "revoked" }
          : { phase: "failed", error: codeOf(error) },
      );
    } finally {
      starting = null;
    }
  })();
  return starting;
}

/** Sends what is waiting and takes in what is new. */
export function syncChat(): Promise<void> {
  again = !!syncing;
  syncing ??= (async () => {
    do {
      again = false;
      if (!client) return;
      try {
        await client.sync();
        show({ offline: false, chats: await client.chats(), devices: client.devices() });
      } catch (error) {
        if (!client) return;
        if (codeOf(error) === "CHAT_DEVICE_REQUIRED") {
          stop();
          return show({ phase: "revoked" });
        }
        const chats = await client.chats().catch(() => state.chats);
        show({ offline: true, chats });
      }
    } while (again);
  })().finally(() => (syncing = null));
  return syncing;
}

/** Does something with the chats and shows the result. */
export async function withChat<T>(action: (chat: ChatClient) => Promise<T>): Promise<T> {
  if (!client) throw new ChatError("CHAT_UNAVAILABLE");
  const active = client;
  try {
    return await action(active);
  } finally {
    if (client === active)
      show({ chats: await active.chats().catch(() => state.chats), devices: active.devices() });
  }
}

/** A chat's newest messages, for the screen. Seeing them marks them as read. */
export async function readChat(chatId: string, pages: number) {
  if (!client) return null;
  const history = await client.history(chatId, pages);
  const unread = state.chats.find((chat) => chat.id === chatId)?.unread;
  if (unread && document.visibilityState === "visible") await withChat((chat) => chat.read(chatId));
  return history;
}

function stop() {
  client?.close();
  client = null;
  close();
}

/** Erases the keys and messages here and starts again as a new device. */
export async function resetChat() {
  const account = accountId || String((await request()).accountId);
  stop();
  await syncing?.catch(() => {});
  await eraseBrowserChat(account);
  state = EMPTY;
  show({});
  await startChat();
}

function plan() {
  clearTimeout(timer);
  if (!listeners.size) return;
  timer = setTimeout(
    () => {
      if (document.visibilityState === "visible" && client) void syncChat().finally(plan);
      else plan();
    },
    watchers ? EVERY_MS : EVERY_QUIET_MS,
  );
}
function visible() {
  if (document.visibilityState === "visible" && client) void syncChat();
}
function subscribe(listener: () => void) {
  if (!listeners.size) {
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", visible);
  }
  listeners.add(listener);
  plan();
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", visible);
    window.removeEventListener("online", visible);
  };
}

/** `open`: this is the messages page, so set chat up. Elsewhere chat only runs
 * if this browser already uses it, once the page itself has settled. */
export function useChatSession(open: boolean, signedInAccount?: string) {
  const session = useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
  useEffect(() => {
    // Someone else signed in without the page loading again.
    if (accountId && signedInAccount && accountId !== signedInAccount) {
      stop();
      accountId = "";
      state = EMPTY;
      show({});
    }
    if (open) {
      watchers++;
      plan();
      // Also tries again after an earlier failure.
      void startChat();
      return () => {
        watchers--;
      };
    }
    if (!signedInAccount || client || state.phase !== "off") return;
    const wait = setTimeout(() => {
      void hasBrowserChat(signedInAccount).then((known) => {
        if (known) void startChat();
      });
    }, 1500);
    return () => clearTimeout(wait);
  }, [open, signedInAccount]);
  return session;
}
