"use client";
import Link from "next/link";
import { publicSectionLink } from "../../lib/domain/section-urls";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
export function AppLifecycle() {
  const pathname = usePathname();
  const [updateReady, setUpdateReady] = useState(false);
  useEffect(() => {
    if (location.origin !== "https://tngo.tv") return;
    function useSectionHost(event: MouseEvent) {
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download")) return;
      const current = new URL(anchor.href);
      if (current.origin !== location.origin) return;
      const destination = publicSectionLink(anchor.href, current);
      if (destination === anchor.href) return;
      // Let the browser cross origins. The framework otherwise requests Flight
      // data and writes the legacy path into history without a document request.
      anchor.href = destination;
      if (!anchor.target || anchor.target === "_self") anchor.target = "_top";
    }
    document.addEventListener("click", useSectionHost, true);
    return () => document.removeEventListener("click", useSectionHost, true);
  }, []);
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
            removers.push(() => worker.removeEventListener("statechange", inspect));
          }
        };
        inspect();
        watch();
        registration.addEventListener("updatefound", watch);
        removers.push(() => registration.removeEventListener("updatefound", watch));
      })
      .catch(() => {
        /* Browser use remains available if registration is unavailable. */
      });
    return () => {
      disposed = true;
      removers.forEach((remove) => remove());
    };
  }, []);
  if (pathname === "/social" || pathname?.startsWith("/social/")) return null;
  return (
    <aside aria-label="TNGO app" className="siteFooterHelp">
      <Link href="/install">Install TNGO TV / app help</Link>
      {updateReady && (
        <p role="status">
          An update is ready. Finish playback and save your work, then close all TNGO windows and
          reopen.
        </p>
      )}
    </aside>
  );
}
