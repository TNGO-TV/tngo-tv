"use client";
import { botCheckMessage, useTurnstile, TurnstileField } from "../../turnstile-field";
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
      <div className="tv-panel grid gap-4" role="status">
        <h2 className="tv-h2">Application sent</h2>
        <div className="tv-actions">
          <Link className="tv-btn-lime" href="/academy/teach/onboarding">
            Continue
          </Link>
        </div>
      </div>
    );
  }
  return (
    <form
      className="tv-form tv-panel"
      onSubmit={submit}
      encType="multipart/form-data"
      aria-label="Instructor application"
    >
      <fieldset disabled={state.kind === "busy"}>
        <div className="tv-pair">
          <label className="tv-field">
            Name
            <input
              className="tv-input"
              name="name"
              autoComplete="name"
              required
              minLength={2}
              maxLength={160}
            />
          </label>
          <label className="tv-field">
            Email
            <input
              className="tv-input"
              name="email"
              type="email"
              autoComplete="email"
              required
              maxLength={320}
            />
          </label>
        </div>
        <div className="tv-pair">
          <label className="tv-field">
            Phone
            <input
              className="tv-input"
              name="phone"
              type="tel"
              autoComplete="tel"
              required
              minLength={5}
              maxLength={40}
            />
          </label>
          <label className="tv-field">
            Country / region
            <input
              className="tv-input"
              name="country"
              autoComplete="country-name"
              required
              minLength={2}
              maxLength={120}
            />
          </label>
        </div>
        <fieldset>
          <legend className="tv-field">Channels</legend>
          <div className="flex flex-wrap gap-2">
            {academyChannels.map((channel) => (
              <label key={channel.slug} className="tv-check tv-chip">
                <input type="checkbox" name="channels" value={channel.slug} />
                <span>{channel.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="tv-field">
          Experience
          <textarea
            className="tv-input"
            name="experience"
            rows={5}
            required
            minLength={10}
            maxLength={4000}
          />
        </label>
        <label className="tv-field">
          Credentials
          <textarea className="tv-input" name="credentials" rows={4} maxLength={4000} />
        </label>
        <div className="tv-field">
          <span>Certifications</span>
          <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)]">
            <label className="tv-btn-ghost">
              Upload
              <input
                className="sr-only"
                name="certificationFiles"
                type="file"
                multiple
                accept="application/pdf,image/jpeg,image/png,image/webp"
              />
            </label>
            <input
              className="tv-input"
              name="certificationLinks"
              aria-label="Certification links"
              inputMode="url"
              maxLength={4000}
            />
          </div>
        </div>
        <label className="tv-field">
          Video link
          <input className="tv-input" name="sampleVideoUrl" type="url" required maxLength={500} />
        </label>
        <label className="tv-field">
          Social links
          <input className="tv-input" name="socialLinks" inputMode="url" maxLength={4000} />
        </label>
        <label className="tv-check">
          <input type="checkbox" name="agreed" required />
          <span>I agree to the instructor terms</span>
        </label>
        {state.kind === "error" && (
          <p className="tv-status" role="alert">
            {state.message}
          </p>
        )}
        <div className="tv-actions">
          <button className="tv-btn-lime" type="submit">
            Apply
          </button>
        </div>
      </fieldset>
      <TurnstileField action="instructor_application" widget={verification.widget} />
    </form>
  );
}
