"use client";

import { useEffect, useRef, useState } from "react";
import { useOpenJoin, VisitorView } from "../figma-layouts/visitor-navigation";

const verificationMessage = "Verify your membership to post Flares and comment.";
const accessEvent = "tngo:social-access";

export function socialResponseError(response: Response, code: unknown, fallback = "") {
  if (
    response.status === 403 &&
    (code === "VERIFICATION_REQUIRED" || code === "MEMBERSHIP_REQUIRED")
  ) {
    window.dispatchEvent(new CustomEvent(accessEvent, { detail: code }));
    return new Error(code === "VERIFICATION_REQUIRED" ? verificationMessage : "Members only.");
  }
  return new Error(typeof code === "string" ? code : fallback);
}

function OpenJoin() {
  const openJoin = useOpenJoin();
  useEffect(() => openJoin?.(), [openJoin]);
  return null;
}

function VerificationPrompt({ dismiss }: { dismiss: () => void }) {
  const verification = useRef<HTMLDialogElement>(null);
  useEffect(() => verification.current?.showModal(), []);
  return (
    <dialog
      ref={verification}
      onClose={dismiss}
      className="visitorJoin"
      aria-labelledby="social-verify-message"
    >
      <form method="dialog">
        <button aria-label="Close">×</button>
      </form>
      <p id="social-verify-message">{verificationMessage}</p>
      <nav className="visitorJoinActions">
        <a href="/account/community">Verify membership</a>
      </nav>
    </dialog>
  );
}

export function SocialAccessPrompts() {
  const [code, setCode] = useState<"VERIFICATION_REQUIRED" | "MEMBERSHIP_REQUIRED" | null>(null);
  const joinSurface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const surface = joinSurface.current;
    if (!surface) return;
    const dismiss = () => setCode(null);
    surface.addEventListener("close", dismiss, true);
    return () => surface.removeEventListener("close", dismiss, true);
  }, [code]);
  useEffect(() => {
    function denied(event: Event) {
      const value = (event as CustomEvent<unknown>).detail;
      if (value === "VERIFICATION_REQUIRED" || value === "MEMBERSHIP_REQUIRED") setCode(value);
    }
    window.addEventListener(accessEvent, denied);
    return () => window.removeEventListener(accessEvent, denied);
  }, []);
  if (code === "VERIFICATION_REQUIRED") return <VerificationPrompt dismiss={() => setCode(null)} />;
  if (code === "MEMBERSHIP_REQUIRED")
    return (
      <div ref={joinSurface}>
        <VisitorView>
          <OpenJoin />
        </VisitorView>
      </div>
    );
  return null;
}
