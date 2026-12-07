"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const subscribeToHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

declare global {
  interface Window {
    tngoAgeConfirmed?: boolean;
  }
}

const AGE_STORAGE_KEY = "tngo-age-confirmed";

export function useTngoAgeGate() {
  const [accepted, setAccepted] = useState(false);
  useEffect(() => {
    let frame: number | null = null;
    try {
      if (window.tngoAgeConfirmed || window.sessionStorage.getItem(AGE_STORAGE_KEY) === "yes") {
        frame = window.requestAnimationFrame(() => setAccepted(true));
      }
    } catch {
      // Hardened browser storage can be unavailable; acceptance still works in memory.
    }
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  const accept = () => {
    window.tngoAgeConfirmed = true;
    try {
      window.sessionStorage.setItem(AGE_STORAGE_KEY, "yes");
    } catch {
      // Keep in-memory acceptance when session storage is unavailable.
    }
    setAccepted(true);
  };

  return { accepted, accept };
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
        <p>
          TNGO TV contains firearms-related media and is intended for viewers aged 18 and older.
        </p>
        <button type="button" suppressHydrationWarning disabled={!interactive} onClick={enter}>
          I am 18 or older <b aria-hidden="true">→</b>
        </button>
        <nav className="agePolicies" aria-label="Policies before entry">
          <Link prefetch={false} href="/legal/terms">
            Terms of Use
          </Link>
          <Link prefetch={false} href="/legal/privacy">
            Privacy &amp; Cookies
          </Link>
          <Link prefetch={false} href="/legal/community">
            Community &amp; Content
          </Link>
          <Link prefetch={false} href="/legal">
            All policies
          </Link>
        </nav>
      </div>
    </dialog>
  );
}

export function AgeGateBoundary() {
  const { accepted, accept } = useTngoAgeGate();
  return <TngoAgeGate accepted={accepted} onAccept={accept} />;
}
