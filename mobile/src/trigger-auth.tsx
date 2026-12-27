import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { View } from "react-native";
import { Action, Copy } from "./foundations.tsx";
import { nativeTriggerDependencies } from "./auth-preparation.tsx";
import { createTriggerSession } from "./trigger-session.ts";
import { triggerConfiguration } from "./runtime.ts";

type Controller = ReturnType<typeof createTriggerSession>;
const Context = createContext<Controller | null>(null);
export function TriggerAuthProvider({ children }: { children: ReactNode }) {
  const [controller] = useState(() =>
    createTriggerSession(triggerConfiguration(), nativeTriggerDependencies()),
  );
  useEffect(() => {
    void controller.initialize().catch(() => {});
  }, [controller]);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot,
  );
  return (
    <Context.Provider value={controller}>
      {children}
      {state.cleanupIncomplete && (
        <View accessibilityRole="alert" style={{ padding: 20, gap: 10 }}>
          <Copy>Some sign-out cleanup could not be completed. Retry on this device.</Copy>
          <Action
            label="Retry sign-out cleanup"
            onPress={() => void controller.signOut().catch(() => {})}
          />
          <Action
            label="Forget this device offline"
            secondary
            onPress={() => void controller.forgetDeviceOffline().catch(() => {})}
          />
        </View>
      )}
    </Context.Provider>
  );
}
export function useTriggerAuth() {
  const controller = useContext(Context);
  if (!controller) throw new Error("TriggerAuthProvider required.");
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.snapshot,
    controller.snapshot,
  );
  return useMemo(
    () => ({
      ...state,
      getToken: controller.getToken,
      signIn: controller.signIn,
      signUp: controller.signUp,
      signOut: controller.signOut,
      forgetDeviceOffline: controller.forgetDeviceOffline,
    }),
    [controller, state],
  );
}
