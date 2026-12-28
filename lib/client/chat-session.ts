"use client";
/** The one chat connection of this browser tab, shared by every Social page. */
import { useEffect, useSyncExternalStore } from "react";
import { ChatError, type ChatCore } from "../domain/chat-client";
import { createChatSession, EMPTY_CHAT_SESSION } from "../domain/chat-session";
import initCore, { exchange } from "./chat-core/core";
import { CHAT_CORE } from "./chat-core/release";
import { eraseBrowserChat, hasBrowserChat, openBrowserChat } from "./chat-store";

const REQUEST_TIMEOUT_MS = 30_000;
const EVERY_MS = 4000;
const EVERY_QUIET_MS = 20_000;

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
    const guarded: ChatCore = (input) => {
      try {
        return exchange(input);
      } catch (error) {
        // 04/C12: Discard poisoned WASM instance after runtime trap so next start reloads cleanly.
        core = null;
        if (error instanceof ChatError) throw error;
        throw new ChatError("CHAT_CORE_RESET");
      }
    };
    return guarded;
  })();
  core.catch(() => (core = null));
  return core;
}

const lifecycleChannel =
  typeof BroadcastChannel === "function" ? new BroadcastChannel("tngo-chat-lifecycle") : null;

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

const session = createChatSession({
  request,
  open: openBrowserChat,
  erase: eraseBrowserChat,
  core: loadCore,
  label: browserLabel,
  randomId: () => crypto.randomUUID(),
  visible: () => document.visibilityState === "visible",
  notifySummary(accountId) {
    lifecycleChannel?.postMessage({ accountId, reason: "summary" });
  },
  notifyInvalidated(accountId, reason) {
    try {
      lifecycleChannel?.postMessage({ accountId, reason });
    } catch {
      // Best-effort cross-tab invalidation; local tab is already wiped.
    }
  },
});
if (lifecycleChannel) {
  lifecycleChannel.onmessage = (event: MessageEvent) => {
    const data = event.data as { accountId?: unknown; reason?: unknown } | null;
    if (data?.reason === "summary" && session.account() === data.accountId) {
      void session.sweep();
      return;
    }
    if (
      data &&
      typeof data.accountId === "string" &&
      (data.reason === "revoked" || data.reason === "erased") &&
      (!session.account() || session.account() === data.accountId)
    ) {
      session.invalidate(data.reason);
    }
  };
}
export const startChat = session.start;
export const syncChat = session.sync;
export const withChat = session.act;
export const readChat = session.read;
export const resetChat = session.reset;

let watchers = 0,
  timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function plan() {
  clearTimeout(timer);
  if (!listeners.size) return;
  timer = setTimeout(
    () => {
      if (document.visibilityState === "visible" && session.running())
        void syncChat().finally(plan);
      else plan();
    },
    watchers ? EVERY_MS : EVERY_QUIET_MS,
  );
}
function visible() {
  if (document.visibilityState === "visible" && session.running()) {
    void session.sweep();
    void syncChat();
  }
}
function subscribe(listener: () => void) {
  if (!listeners.size) {
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", visible);
  }
  listeners.add(listener);
  const unsubscribe = session.subscribe(listener);
  plan();
  return () => {
    unsubscribe();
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
  const current = useSyncExternalStore(subscribe, session.snapshot, () => EMPTY_CHAT_SESSION);
  useEffect(() => {
    // Someone else signed in without the page loading again.
    if (session.account() && signedInAccount && session.account() !== signedInAccount)
      session.leave();
    if (open) {
      watchers++;
      plan();
      // Also tries again after an earlier failure.
      void startChat();
      return () => {
        watchers--;
      };
    }
    if (!signedInAccount || session.snapshot().phase !== "off") return;
    const wait = setTimeout(() => {
      void hasBrowserChat(signedInAccount).then((known) => {
        if (known) void startChat();
      });
    }, 1500);
    return () => clearTimeout(wait);
  }, [open, signedInAccount]);
  return current;
}
