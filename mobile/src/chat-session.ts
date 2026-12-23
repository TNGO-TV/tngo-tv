/** The one chat connection of the app, shared by the header and Messages. */
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { randomUUID } from "expo-crypto";
import { createChatSession } from "../../lib/domain/chat-session.ts";
import { exchange } from "../modules/tngo-chat-core/index.ts";
import { eraseAppChat, hasAppChat, openAppChat } from "./chat-storage.ts";
import { createChatTransport } from "./messages-data.ts";

const EVERY_MS = 4000;
const EVERY_QUIET_MS = 20_000;

let signedIn: string | null = null;
let getToken: () => Promise<string | null> = async () => null;
const transport = createChatTransport(() => getToken());

/** What people recognise their phone by in the list of devices. Not the name
 * they gave it: that often holds their own. */
function phoneLabel() {
  if (Platform.OS === "ios") return Platform.isPad ? "TNGO app on iPad" : "TNGO app on iPhone";
  const model = (Platform.constants as { Model?: unknown }).Model;
  return ("TNGO app on " + (typeof model === "string" && model ? model : "Android")).slice(0, 60);
}
const seen = () => AppState.currentState === "active";

export const chat = createChatSession({
  request: transport.request,
  open: (accountId) => openAppChat(accountId),
  erase: (accountId) => eraseAppChat(accountId),
  core: async () => exchange,
  account: async () => (signedIn && (await hasAppChat(signedIn)) ? signedIn : null),
  label: phoneLabel,
  randomId: randomUUID,
  visible: seen,
});

/** Stops chat and erases what this phone keeps for an account. */
export async function clearAccountChat(accountId: string) {
  transport.clear();
  chat.leave();
  await eraseAppChat(accountId);
}

let watchers = 0,
  timer: ReturnType<typeof setTimeout> | undefined,
  appState: { remove: () => void } | undefined;
const listeners = new Set<() => void>();
function plan() {
  clearTimeout(timer);
  if (!listeners.size) return;
  timer = setTimeout(
    () => {
      if (seen() && chat.running()) void chat.sync().finally(plan);
      else plan();
    },
    watchers ? EVERY_MS : EVERY_QUIET_MS,
  );
}
function subscribe(listener: () => void) {
  if (!listeners.size)
    appState = AppState.addEventListener("change", () => {
      if (seen() && chat.running()) void chat.sync();
    });
  listeners.add(listener);
  const unsubscribe = chat.subscribe(listener);
  plan();
  return () => {
    unsubscribe();
    listeners.delete(listener);
    if (listeners.size) return;
    clearTimeout(timer);
    appState?.remove();
  };
}

/** `open`: Messages is on screen, so set chat up. Elsewhere chat only runs if
 * this phone already uses it. */
export function useChat(
  open: boolean,
  userId: string | null | undefined,
  token: () => Promise<string | null>,
) {
  const session = useSyncExternalStore(subscribe, chat.snapshot, chat.snapshot);
  useEffect(() => {
    signedIn = userId ?? null;
    getToken = userId ? token : async () => null;
    // Signed out, or someone else signed in.
    if (chat.account() && chat.account() !== userId) {
      transport.clear();
      chat.leave();
    }
    if (!userId) return;
    if (open) {
      watchers++;
      plan();
      // Also tries again after an earlier failure.
      void chat.start();
      return () => {
        watchers--;
      };
    }
    if (chat.snapshot().phase !== "off") return;
    let active = true;
    void hasAppChat(userId)
      .then((known) => {
        if (active && known) void chat.start();
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, userId, token]);
  return session;
}
