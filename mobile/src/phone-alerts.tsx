import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { randomUUID } from "expo-crypto";
import type { Notification } from "expo-notifications";
import { errorMessage, AppError } from "./contracts.ts";
import { Action, Copy } from "./foundations.tsx";
import { object } from "./site-data.ts";
import type { createTransport } from "./transport.ts";

type Api = ReturnType<typeof createTransport>;
/** The address this phone last gave TNGO. Its presence means alerts are on. */
const key = "tngo-alerts";
/** Marks an address whose member signed out before the site could be told. */
const leaving = "off:";
const path = "/api/mobile/v1/alerts";
const native = Platform.OS === "ios" || Platform.OS === "android";
// Loaded only when used, so a phone without Google's services can still open the app.
const library = () => import("expo-notifications");
const accepted = (value: unknown) => {
  if (object(value).ok !== true) throw new AppError("INVALID_RESPONSE");
};

/** A site that does not know alerts yet simply has none. */
export function alertsOffered(value: unknown, platform: string) {
  const { alerts } = object(value);
  return typeof alerts === "object" && alerts !== null && object(alerts)[platform] === true;
}
async function address() {
  const { getDevicePushTokenAsync } = await library();
  // An iPhone that can't reach Apple never answers.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new AppError("UNAVAILABLE")), 15_000);
  });
  try {
    const { data } = await Promise.race([getDevicePushTokenAsync(), late]);
    if (typeof data !== "string") throw new AppError("UNAVAILABLE");
    return data;
  } finally {
    clearTimeout(timer);
  }
}
async function give(api: Api, token: string) {
  await api.request(path, accepted, {
    body: { on: true, platform: Platform.OS, token },
    idempotencyKey: randomUUID(),
  });
  await SecureStore.setItemAsync(key, token);
}
/** Asks the phone's permission. False when the person, or the phone's settings, said no. */
export async function turnAlertsOn(api: Api) {
  const notifications = await library();
  // Android shows its question only once a channel exists.
  if (Platform.OS === "android")
    await notifications.setNotificationChannelAsync("social", {
      name: "Social",
      importance: notifications.AndroidImportance.DEFAULT,
    });
  const { granted } = await notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  if (!granted) return false;
  await give(api, await address());
  return true;
}
export async function turnAlertsOff(api: Api, signal?: AbortSignal) {
  if (!native) return;
  const token = (await SecureStore.getItemAsync(key))?.replace(leaving, "");
  if (!token) return;
  await api.request(path, accepted, {
    body: { on: false, token },
    idempotencyKey: randomUUID(),
    auth: "optional",
    signal,
  });
  await SecureStore.deleteItemAsync(key);
}
/** Signing out never waits long for this. What fails here is tried again by `useAlertUpkeep`. */
export async function forgetPhone(api: Api) {
  const saved = native ? await SecureStore.getItemAsync(key).catch(() => null) : null;
  if (!saved) return;
  if (!saved.startsWith(leaving))
    await SecureStore.setItemAsync(key, leaving + saved).catch(() => {});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  await turnAlertsOff(api, controller.signal).catch(() => {});
  clearTimeout(timer);
}

/** Keeps the address current, and takes this phone off the list once nobody is signed in. */
export function useAlertUpkeep(api: Api, ready: boolean, signedIn: boolean) {
  useEffect(() => {
    if (!native || !ready) return;
    void (async () => {
      const saved = await SecureStore.getItemAsync(key);
      if (!saved) return;
      if (!signedIn || saved.startsWith(leaving)) return turnAlertsOff(api);
      const { getPermissionsAsync } = await library();
      if (!(await getPermissionsAsync()).granted) return turnAlertsOff(api);
      // Every start, because the phone can change its address and the site can drop a dead one.
      await give(api, await address());
    })().catch(() => {});
  }, [api, ready, signedIn]);
}
const chat = (notification: Notification) => notification.request.content.data?.kind === "message";
/** Opens the chats or the notification list when an alert is tapped, also when the tap started
 * the app. */
export function useAlertTaps(open: (messages: boolean) => void) {
  const latest = useRef(open);
  useEffect(() => {
    latest.current = open;
  }, [open]);
  useEffect(() => {
    if (!native) return;
    let alive = true;
    let stop = () => {};
    void library()
      .then((notifications) => {
        if (!alive) return;
        notifications.setNotificationHandler({
          // An open app already shows new chat messages itself.
          handleNotification: async (notification) => ({
            shouldShowBanner: !chat(notification),
            shouldShowList: !chat(notification),
            shouldPlaySound: false,
            shouldSetBadge: false,
          }),
        });
        const listener = notifications.addNotificationResponseReceivedListener((tap) =>
          latest.current(chat(tap.notification)),
        );
        stop = () => listener.remove();
        const first = notifications.getLastNotificationResponse();
        if (first) {
          notifications.clearLastNotificationResponse();
          latest.current(chat(first.notification));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
      stop();
    };
  }, []);
}

export function PhoneAlerts({ api }: { api: Api }) {
  const [state, setState] = useState<"none" | "off" | "on" | "refused">("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const read = useCallback(
    async (signal: AbortSignal) => {
      const offered = await api.request(
        "/api/mobile/v1/settings",
        (value) => alertsOffered(value, Platform.OS),
        { signal, auth: "optional" },
      );
      if (!offered) return "none" as const;
      const { getPermissionsAsync } = await library();
      const permission = await getPermissionsAsync();
      if (!permission.granted && !permission.canAskAgain) return "refused" as const;
      const saved = await SecureStore.getItemAsync(key);
      return permission.granted && saved && !saved.startsWith(leaving) ? "on" : "off";
    },
    [api],
  );
  useEffect(() => {
    if (!native) return;
    const controller = new AbortController();
    const refresh = () =>
      void read(controller.signal)
        .then((next) => {
          if (!controller.signal.aborted) setState(next);
        })
        .catch(() => {});
    refresh();
    // Back from the phone's own settings.
    const listener = AppState.addEventListener("change", (value) => {
      if (value === "active") refresh();
    });
    return () => {
      controller.abort();
      listener.remove();
    };
  }, [read]);
  if (state === "none") return null;
  const change = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (state === "refused") await Linking.openSettings();
      else if (state === "on") {
        await turnAlertsOff(api);
        setState("off");
      } else setState((await turnAlertsOn(api)) ? "on" : "refused");
    } catch (reason) {
      setError(reason);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 12 }} testID="phone-alerts">
      <Copy>
        {state === "on"
          ? "Alerts are on for this phone."
          : state === "refused"
            ? "Alerts are blocked in this phone's settings."
            : "Get an alert on this phone when someone messages or follows you, comments or reacts."}
      </Copy>
      {error !== undefined && (
        <Copy kind="small">
          {error instanceof AppError ? errorMessage[error.code] : errorMessage.UNAVAILABLE}
        </Copy>
      )}
      <Action
        label={
          state === "on"
            ? "Turn off alerts"
            : state === "refused"
              ? "Open settings"
              : "Turn on alerts"
        }
        secondary={state !== "off"}
        disabled={busy}
        onPress={() => void change()}
      />
    </View>
  );
}
