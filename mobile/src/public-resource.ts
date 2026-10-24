import { useCallback, useMemo, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { createPublishedRead } from "./published-read.ts";

export function usePublicResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const store = useMemo(() => createPublishedRead(load), [load]);
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useFocusEffect(useCallback(() => {
    void store.refresh();
    const listener = AppState.addEventListener("change", (next) => { if (next === "active") void store.refresh(); else store.suspend(); });
    return () => { listener.remove(); store.suspend(); };
  }, [store]));
  return { data: state.data, error: state.error, retry: () => { void store.refresh(); } };
}
