"use client";
import { botCheckMessage, useTurnstile, TurnstileField } from "../../turnstile-field";
import "../_ui/tiles.css";
import { useState } from "react";
import Link from "next/link";
import { academyChannels } from "../../../lib/domain/academy-layout";

type State =
  { kind: "idle" } | { kind: "busy" } | { kind: "error"; message: string } | { kind: "done" };

const leadTokenKey = "tngo.teach.leadToken";

/** Instructor sign-up. Field labels only; the API saves the application privately in D1. */
export function TeachSignUpForm() {
  const verification = useTurnstile();
  const [state, setState] = useState<State>({ kind: "idle" });
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState({ kind: "busy" });
    try {
      const response = await fetch("/api/academy/instructor-applications", {
        method: "POST",
        headers: verification.headers(),
        body: new FormData(event.currentTarget),
      });
      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
        leadToken?: string;
      };
      if (!response.ok)
        return setStatusError(botCheckMessage(data.error) ?? data.message ?? "Try again.");
      if (data.leadToken) {
        try {
          sessionStorage.setItem(leadTokenKey, data.leadToken);
        } catch {
          /* storage unavailable */
        }
      }
      setState({ kind: "done" });
    } catch {
      setStatusError("Try again.");
    } finally {
      verification.reset();
    }
  }
  function setStatusError(message: string) {
    setState({ kind: "error", message });
  }
  if (state.kind === "done") {
    return (
      <div className="taForm" role="status">
        <h2>Application sent</h2>
        <div className="taActions">
          <Link className="taBtn" href="/academy/teach/onboarding/account">
            Continue
          </Link>
        </div>
      </div>
    );
  }
  return (
    <form
      className="taForm"
      onSubmit={submit}
      encType="multipart/form-data"
      aria-labelledby="teach-title"
    >
      <fieldset disabled={state.kind === "busy"}>
        <div className="taPair">
          <label>
            Name
            <input name="name" autoComplete="name" required minLength={2} maxLength={160} />
          </label>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required maxLength={320} />
          </label>
        </div>
        <div className="taPair">
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              required
              minLength={5}
              maxLength={40}
            />
          </label>
          <label>
            Country / region
            <input
              name="country"
              autoComplete="country-name"
              required
              minLength={2}
              maxLength={120}
            />
          </label>
        </div>
        <fieldset className="taChips">
          <legend>Channels</legend>
          {academyChannels.map((channel) => (
            <label key={channel.slug} className="taChip">
              <input type="checkbox" name="channels" value={channel.slug} />
              <span>{channel.name}</span>
            </label>
          ))}
        </fieldset>
        <label>
          Experience
          <textarea name="experience" rows={5} required minLength={10} maxLength={4000} />
        </label>
        <label>
          Credentials
          <textarea name="credentials" rows={4} maxLength={4000} />
        </label>
        <div className="taField">
          <span>Certifications</span>
          <div className="taUpload">
            <label className="taBtn isGhost">
              Upload
              <input
                name="certificationFiles"
                type="file"
                multiple
                accept="application/pdf,image/jpeg,image/png,image/webp"
              />
            </label>
            <input
              name="certificationLinks"
              aria-label="Certification links"
              inputMode="url"
              maxLength={4000}
            />
          </div>
        </div>
        <label>
          Video link
          <input name="sampleVideoUrl" type="url" required maxLength={500} />
        </label>
        <label>
          Social links
          <input name="socialLinks" inputMode="url" maxLength={4000} />
        </label>
        <label className="taCheck">
          <input type="checkbox" name="agreed" required />
          <span>I agree to the instructor terms</span>
        </label>
        {state.kind === "error" && (
          <p className="taError" role="alert">
            {state.message}
          </p>
        )}
        <div className="taActions">
          <button className="taBtn" type="submit">
            Apply
          </button>
        </div>
      </fieldset>
      <TurnstileField action="instructor_application" widget={verification.widget} />
    </form>
  );
}
