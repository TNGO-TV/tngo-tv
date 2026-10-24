import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { createPublishedRead } from "./published-read.ts";

export function usePublicResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const store = useMemo(() => createPublishedRead(load), [load]);
  const state = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = AppState.currentState == null || AppState.currentState === "active";
    if (active.current) void store.refresh(); else store.suspend();
    const listener = AppState.addEventListener("change", (next) => {
      active.current = next === "active";
      if (active.current) void store.refresh(); else store.suspend();
    });
    return () => { active.current = false; listener.remove(); store.suspend(); };
  }, [store]));
  // A write finishing after blur/background must not reopen an inactive read gate.
  return { data: state.data, error: state.error, retry: () => { if (active.current) void store.refresh(); } };
}
