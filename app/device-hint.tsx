"use client";

import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { hintWidth, subscribeViewport, viewportDevice, viewportWidth, type ViewportDevice } from "./viewport";

const DeviceHint = createContext<ViewportDevice>("desktop");

/** Carries the server's first guess (from the request) to the frame views. */
export function DeviceHintProvider({ device, children }: { device: ViewportDevice; children: ReactNode }) {
  return <DeviceHint.Provider value={device}>{children}</DeviceHint.Provider>;
}

/** The frame device and width: the request's guess while rendering on the server and during
 * hydration, then the real viewport. */
export function useViewport() {
  const hint = useContext(DeviceHint);
  const device = useSyncExternalStore(subscribeViewport, viewportDevice, () => hint);
  const width = useSyncExternalStore(subscribeViewport, viewportWidth, () => hintWidth[hint]);
  return { device, width };
}
