"use client";
import { useEffect, useRef, useState } from "react";
import { AccessCard, invitationSteps } from "../../access-kit/access-shell";

const DESTINATIONS = [
  "/welcome",
  "/channel-studio",
  "/creators/onboarding",
  "/academy/teach/onboarding",
] as const;

/** Accepts the invitation in this browser as soon as the signed-in member arrives. */
export function AcceptClient() {
  const [state, setState] = useState<"working" | "done" | "error">("working"),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0),
    started = useRef(-1);
  useEffect(() => {
    if (started.current === attempt) return;
    started.current = attempt;
    void (async () => {
      try {
        const response = await fetch("/api/invitations/accept", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
          }),
          result = (await response.json()) as { message?: string; next: string };
        if (!response.ok) throw Error(result.message ?? "This invitation is unavailable.");
        if (!(DESTINATIONS as readonly string[]).includes(result.next))
          throw Error("Please try again.");
        if (sessionStorage.getItem("tngo_signup_completed") === "1") {
          try {
            const signal = await fetch("/api/funnel", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ event: "signup_completed" }),
            });
            if (signal.ok) sessionStorage.removeItem("tngo_signup_completed");
          } catch {
            /* Acceptance still succeeds. */
          }
        }
        setState("done");
        window.location.assign(result.next);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Please try again.");
        setState("error");
      }
    })();
  }, [attempt]);

  if (state === "error")
    return (
      <AccessCard
        steps={invitationSteps(2)}
        heading="We couldn't accept it yet"
        intro={
          <p>
            Your invitation is tied to the email address it was sent to. Make sure you&apos;re
            signed in with that address, or open the link in the invitation email again.
          </p>
        }
      >
        <p className="ax-alert" role="alert">
          {error}
        </p>
        <div className="ax-actions ax-actionsTop">
          <button
            type="button"
            className="ax-btn"
            onClick={() => {
              setState("working");
              setError("");
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
          <a className="ax-btn ax-btnGhost" href="/sign-in?return_to=%2Finvite%2Faccept">
            Sign in with another account
          </a>
        </div>
      </AccessCard>
    );
  return (
    <AccessCard steps={invitationSteps(2)} heading="Accepting your invitation">
      <div className="ax-working" role="status">
        <div className="ax-progress" />
        <ul className="ax-tasks">
          <li data-state="done">Account created</li>
          <li data-state="done">Email confirmed</li>
          <li data-state={state === "done" ? "done" : "current"}>Accepting your invitation</li>
          <li data-state={state === "done" ? "current" : "next"}>Opening your welcome page</li>
        </ul>
      </div>
    </AccessCard>
  );
}
