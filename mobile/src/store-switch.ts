import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { AppError } from "./contracts.ts";
import { object } from "./site-data.ts";
import type { createTransport } from "./transport.ts";

const key = "tngo-store";
const read = async () =>
  Platform.OS === "web"
    ? (globalThis.localStorage?.getItem(key) ?? null)
    : SecureStore.getItemAsync(key);
const write = async (value: string) => {
  if (Platform.OS === "web") globalThis.localStorage?.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
};
export function parseSettings(value: unknown): { store: boolean } {
  const { store } = object(value);
  if (typeof store !== "boolean") throw new AppError("INVALID_RESPONSE");
  return { store };
}

/**
 * The one switch for the Store. The site decides, through TNGO_APP_STORE, so it needs no new build.
 * The last answer is kept for the next start; with no answer yet the Store shows.
 */
export function useStoreOn(api: ReturnType<typeof createTransport>) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    let answered = false;
    void read()
      .then((saved) => {
        if (!answered && !controller.signal.aborted && saved === "off") setOn(false);
      })
      .catch(() => {});
    void api
      .request("/api/mobile/v1/settings", parseSettings, {
        signal: controller.signal,
        auth: "optional",
      })
      .then(({ store }) => {
        answered = true;
        setOn(store);
        return write(store ? "on" : "off");
      })
      .catch(() => {});
    return () => controller.abort();
  }, [api]);
  return on;
}
