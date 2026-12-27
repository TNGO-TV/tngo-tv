"use client";

import Link from "next/link";
import { AGE_COOKIE, ageConfirmedFromCookie } from "../lib/domain/age-confirmation";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

declare global {
  interface Window {
    tngoAgeConfirmed?: boolean;
  }
}

const AGE_STORAGE_KEY = "tngo-age-confirmed";
const AgeConfirmedOnServer = createContext(false);
/** Root layout passes the request's confirmation so hydration matches the server HTML. */
export function AgeConfirmationProvider({
  confirmed,
  children,
}: {
  confirmed: boolean;
  children: ReactNode;
}) {
  return (
    <AgeConfirmedOnServer.Provider value={confirmed}>{children}</AgeConfirmedOnServer.Provider>
  );
}

const ageListeners = new Set<() => void>();
function subscribeToAge(listener: () => void) {
  ageListeners.add(listener);
  return () => {
    ageListeners.delete(listener);
  };
}
function confirmedInBrowser() {
  if (window.tngoAgeConfirmed) return true;
  if (ageConfirmedFromCookie(document.cookie)) return true;
  try {
    return window.sessionStorage.getItem(AGE_STORAGE_KEY) === "yes";
  } catch {
    // Hardened browser storage can be unavailable; the cookie and memory still work.
    return false;
  }
}

/** One confirmation for the whole browser session. Every gate on every page reads the same
 * store synchronously, so moving between pages never mounts the gate again, even for a frame. */
export function useTngoAgeGate() {
  const confirmedOnServer = useContext(AgeConfirmedOnServer);
  const accepted = useSyncExternalStore(
    subscribeToAge,
    confirmedInBrowser,
    () => confirmedOnServer,
  );
  const accept = () => {
    window.tngoAgeConfirmed = true;
    try {
      window.sessionStorage.setItem(AGE_STORAGE_KEY, "yes");
    } catch {
      // Keep in-memory acceptance when session storage is unavailable.
    }
    document.cookie = `${AGE_COOKIE}=1; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    for (const listener of ageListeners) listener();
  };

  return { accepted, accept };
}

export function safePolicyReturnPath(value: string | null | undefined): string {
  if (typeof value !== "string") return "/";
  const trimmed = value.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    trimmed.startsWith("/legal")
  ) {
    return "/";
  }
  return trimmed;
}

function policyHrefWithReturn(policyPath: string, currentPath: string): string {
  const safeReturn = safePolicyReturnPath(currentPath);
  return safeReturn === "/"
    ? policyPath
    : `${policyPath}?return_to=${encodeURIComponent(safeReturn)}`;
}

export function TngoAgeGate({ accepted, onAccept }: { accepted: boolean; onAccept: () => void }) {
  const interactive = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (accepted || !interactive || !dialog || window.tngoAgeConfirmed) return;
    // The server renders a visible, non-interactive entry surface. Upgrade it
    // to a native modal after hydration so the rest of the document is inert.
    if (!dialog.matches(":modal")) {
      dialog.close();
      dialog.showModal();
    }
    headingRef.current?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [accepted, interactive]);

  if (accepted) return null;
  const currentPath =
    interactive && typeof window !== "undefined"
      ? `${window.location.pathname}${window.location.search}`
      : "/";
  function enter() {
    dialogRef.current?.close();
    onAccept();
    window.requestAnimationFrame(() => {
      // Entry has no invoking button. Give the viewer a useful visible starting
      // point once the dialog is removed, rather than leaving focus on body.
      document.querySelector<HTMLElement>(".siteBrand")?.focus({ preventScroll: true });
    });
  }
  return (
    <dialog
      ref={dialogRef}
      open
      suppressHydrationWarning
      className="age"
      aria-modal="true"
      aria-labelledby="tngo-age-heading"
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)"),
        );
        const first = controls[0],
          last = controls.at(-1);
        if (
          event.shiftKey &&
          (document.activeElement === first || document.activeElement === headingRef.current)
        ) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
    >
      <div className="ageCard">
        <img
          className="ageLogo"
          src="/branding/tngo-white-380.webp"
          srcSet="/branding/tngo-white-160.webp 160w, /branding/tngo-white-380.webp 380w"
          sizes="190px"
          width={380}
          height={149}
          alt="TNGO"
        />
        <p className="eyebrow">INDEPENDENT FIREARMS MEDIA</p>
        <h1 ref={headingRef} tabIndex={-1} id="tngo-age-heading">
          Built for Freedom.
          <br />
          Built for Independence.
          <br />
          Built for Shooters.
        </h1>
        <button type="button" suppressHydrationWarning disabled={!interactive} onClick={enter}>
          I am 18 or older
        </button>
        <nav className="agePolicies" aria-label="Policies before entry">
          <Link prefetch={false} href={policyHrefWithReturn("/legal/terms", currentPath)}>
            Terms of Use
          </Link>
          <Link prefetch={false} href={policyHrefWithReturn("/legal/privacy", currentPath)}>
            Privacy &amp; Cookies
          </Link>
          <Link prefetch={false} href={policyHrefWithReturn("/legal/community", currentPath)}>
            Community &amp; Content
          </Link>
          <Link prefetch={false} href={policyHrefWithReturn("/legal", currentPath)}>
            All policies
          </Link>
        </nav>
      </div>
    </dialog>
  );
}

export function AgeGateBoundary({ policyReadingPath = false }: { policyReadingPath?: boolean }) {
  const { accepted, accept } = useTngoAgeGate();
  const interactive = useSyncExternalStore(subscribeToHydration, clientReady, serverReady);
  if (policyReadingPath) {
    if (accepted) return null;
    const returnTo =
      interactive && typeof window !== "undefined"
        ? safePolicyReturnPath(new URLSearchParams(window.location.search).get("return_to"))
        : "/";
    // Policy-only pre-entry reading path: never blocks legal text and saves no consent.
    return (
      <div role="region" aria-label="Policy review before entry" className="tv-container py-3">
        <Link prefetch={false} href={returnTo} className="tv-btn-ghost">
          Return to entry decision
        </Link>
      </div>
    );
  }
  return <TngoAgeGate accepted={accepted} onAccept={accept} />;
}
