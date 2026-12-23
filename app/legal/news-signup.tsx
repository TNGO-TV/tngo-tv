"use client";
import { useState, type FormEvent } from "react";
import "./news-signup.css";

// TNGO's sign-up page in Trigger CRM. It keeps the address, sends the email that asks for a yes, and never shows it to staff.
const NEWS_SIGNUP_URL = "https://app.tervory.com/join/tngo-tv/box";
const UNAVAILABLE = "Sign-up is unavailable right now. Try again shortly.";

export async function requestNews(email: string): Promise<string | null> {
  try {
    const response = await fetch(NEWS_SIGNUP_URL, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return null;
    if (response.status === 422) return "Enter a complete email address.";
    if (response.status === 429) return "Too many tries. Wait a minute and try again.";
    return UNAVAILABLE;
  } catch {
    return UNAVAILABLE;
  }
}

export function NewsSignup() {
  const [state, setState] = useState<"ready" | "busy" | "asked">("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setState("busy");
    setProblem(null);
    const wrong = await requestNews(email);
    setProblem(wrong);
    setState(wrong ? "ready" : "asked");
  };
  return (
    <section className="newsSignup ph-mask" aria-labelledby="newsSignupTitle">
      <div>
        <h2 id="newsSignupTitle">TNGO news by email</h2>
        <p>New films, live matches and events, straight to your inbox.</p>
      </div>
      {state === "asked" ? (
        <p className="newsSignupAsked" role="status">
          <strong>Check your inbox.</strong> We sent you one email. Press the button in it and
          you’re in.
        </p>
      ) : (
        <form onSubmit={(event) => void submit(event)}>
          <div className="newsSignupRow">
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={254}
              placeholder="Your email address"
              aria-label="Your email address"
              aria-describedby="newsSignupWords"
            />
            <button type="submit" disabled={state === "busy"}>
              {state === "busy" ? "Sending…" : "Sign me up"}
            </button>
          </div>
          {problem && (
            <p className="newsSignupProblem" role="alert">
              {problem}
            </p>
          )}
          <p id="newsSignupWords" className="newsSignupWords">
            Email me news and offers from TNGO TV. I can unsubscribe at any time. TNGO staff never
            see your address.
          </p>
        </form>
      )}
    </section>
  );
}
