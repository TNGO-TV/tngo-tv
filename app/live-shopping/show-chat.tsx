"use client";

import React, { useEffect, useRef, useState } from "react";
import { SHOW_MESSAGE_MAX, type ShowMessage } from "../../lib/domain/live-shopping";
import Link from "../visitor-navigation";

/** Questions to the host. The newest message sits beside the message box. */
export function ShowChat({
  showId,
  messages,
  signedIn,
}: {
  showId: string;
  messages: ShowMessage[];
  signedIn: boolean;
}) {
  const endpoint = `/api/v1/live-shopping/shows/${encodeURIComponent(showId)}/messages`;
  // The shared copy of the chat is a few seconds old, so the viewer's own message is added here.
  const [sent, setSent] = useState<ShowMessage[]>([]);
  const [reported, setReported] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; profile?: boolean } | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const lines = [
    ...messages,
    ...sent.filter((own) => !messages.some((message) => message.id === own.id)),
  ].filter((message) => !reported.includes(message.id));
  const newest = lines.at(-1)?.id;

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [newest]);

  async function post(url: string, body: object) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json().catch(() => ({}))) as {
      error?: string;
      message?: ShowMessage | string;
    };
    return { ok: response.ok, ...answer };
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const answer = await post(endpoint, { text });
      if (answer.ok && typeof answer.message === "object") {
        const own = answer.message;
        setSent((now) => [...now.slice(-9), own]);
        setText("");
      } else if (answer.error === "PROFILE_REQUIRED")
        setNotice({ text: "Choose the name people see first.", profile: true });
      else
        setNotice({
          text: typeof answer.message === "string" ? answer.message : "Your message wasn't sent.",
        });
    } catch {
      setNotice({ text: "Your message wasn't sent. Try again." });
    } finally {
      setBusy(false);
    }
  }

  async function report(message: ShowMessage) {
    const answer = await post(`${endpoint}/${encodeURIComponent(message.id)}/report`, {}).catch(
      () => ({ ok: false }),
    );
    if (answer.ok) setReported((now) => [...now, message.id]);
    else setNotice({ text: "The report wasn't sent. Try again." });
  }

  return (
    <div className="showChat">
      {lines.length > 0 ? (
        <ul ref={list} aria-label="Chat" aria-live="polite">
          {lines.map((message) => (
            <li key={message.id} data-host={message.host ? "true" : undefined}>
              <strong>{message.name}</strong>
              <span>{message.text}</span>
              {signedIn && !message.host && !sent.some((own) => own.id === message.id) ? (
                <button
                  type="button"
                  aria-label={`Report ${message.name}'s message`}
                  onClick={() => void report(message)}
                >
                  Report
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="showChatEmpty">Ask the host about anything you see in the show.</p>
      )}
      {signedIn ? (
        <form onSubmit={(event) => void send(event)}>
          <input
            aria-label="Ask the host"
            placeholder="Ask the host"
            maxLength={SHOW_MESSAGE_MAX}
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" className="tv-btn-lime" disabled={busy}>
            Send
          </button>
        </form>
      ) : (
        <Link
          prefetch={false}
          href="/sign-in?return_to=%2Flive-shopping"
          className="tv-btn-lime showChatJoin"
        >
          Sign in to ask the host
        </Link>
      )}
      {notice ? (
        <p role="alert" className="showChatNotice">
          {notice.text}{" "}
          {notice.profile ? (
            <Link prefetch={false} href="/social">
              Set up your profile
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
