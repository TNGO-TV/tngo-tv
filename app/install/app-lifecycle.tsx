"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
export function AppLifecycle() {
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    let disposed = false;
    const removers: (() => void)[] = [];
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (disposed) return;
        const inspect = () => {
          if (!disposed) setUpdateReady(Boolean(registration.waiting));
        };
        const watch = () => {
          const worker = registration.installing;
          if (worker) {
            worker.addEventListener("statechange", inspect);
            removers.push(() =>
              worker.removeEventListener("statechange", inspect),
            );
          }
        };
        inspect();
        watch();
        registration.addEventListener("updatefound", watch);
        removers.push(() =>
          registration.removeEventListener("updatefound", watch),
        );
      })
      .catch(() => {
        /* Browser use remains available if registration is unavailable. */
      });
    return () => {
      disposed = true;
      removers.forEach((remove) => remove());
    };
  }, []);
  return (
    <aside aria-label="TNGO app" style={{ padding: "1rem", fontSize: "1rem" }}>
      <Link href="/install">Install TNGO TV / app help</Link>
      {updateReady && (
        <p role="status">
          An update is ready. Finish playback and save your work, then close all
          TNGO windows and reopen.
        </p>
      )}
    </aside>
  );
}
