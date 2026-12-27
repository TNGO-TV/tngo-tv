"use client";
import { useEffect, useState } from "react";
import DirectorView from "./director-view";
import { Handoff } from "./handoff";

/** The existing Studio layout and this server capability route both enforce owner access. */
export function DirectorEntry() {
  const [access, setAccess] = useState({
    enabled: false,
    fixtureControls: false,
    offlineReview: false,
  });
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/studio/director/access", {
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const body: unknown = response.ok ? await response.json() : {};
        const value = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
        return {
          enabled: value.enabled === true,
          fixtureControls: value.fixtureControls === true,
          offlineReview: value.offlineReview === true,
        };
      })
      .then((allowed) => {
        if (!controller.signal.aborted) setAccess(allowed);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setAccess({ enabled: false, fixtureControls: false, offlineReview: false });
      });
    return () => controller.abort();
  }, []);
  return (
    <>
      {access.enabled && <Handoff />}
      <DirectorView
        enabled={access.enabled}
        fixtureControls={access.fixtureControls}
        offlineReview={access.offlineReview}
      />
    </>
  );
}
