"use client";
import { useUser } from "@clerk/react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { hasCustomerSession, subscribeCustomerSession } from "../../lib/client/customer-session";
import "./feedback.css";
export function PublicFeedback() {
  const signedIn = useSyncExternalStore(subscribeCustomerSession, hasCustomerSession, () => false);
  return signedIn ? <FeedbackForm isSignedIn /> : null;
}
export function FeedbackButton() {
  const { isSignedIn } = useUser();
  return <FeedbackForm isSignedIn={Boolean(isSignedIn)} />;
}
function FeedbackForm({ isSignedIn }: { isSignedIn: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    if (!isSignedIn) node?.close();
  }, [isSignedIn]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget,
      data = new FormData(form);
    data.set("url", window.location.pathname);
    data.set("width", String(window.innerWidth));
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/feedback", { method: "POST", body: data }),
        result = (await response.json()) as { message?: string };
      if (!response.ok) throw Error(result.message ?? "Please try again.");
      form.reset();
      setMessage("Feedback received.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  if (!isSignedIn) return null;
  return (
    <>
      <button className="feedbackLaunch" onClick={() => dialog.current?.showModal()}>
        Feedback
      </button>
      <dialog className="feedbackDialog" ref={dialog} aria-labelledby="feedback-heading">
        <form onSubmit={submit}>
          <h2 id="feedback-heading">Feedback</h2>
          <label>
            Message
            <textarea name="message" maxLength={5000} required rows={5} />
          </label>
          <label>
            Screenshot
            <input name="screenshot" type="file" accept="image/png,image/jpeg,image/webp" />
          </label>
          <div>
            <button disabled={busy}>{busy ? "Sending…" : "Send feedback"}</button>
            <button type="button" onClick={() => dialog.current?.close()}>
              Close
            </button>
          </div>
          {message && <p role="status">{message}</p>}
        </form>
      </dialog>
    </>
  );
}
