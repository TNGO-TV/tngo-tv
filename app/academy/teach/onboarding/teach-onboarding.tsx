"use client";
import { useEffect, useState } from "react";
import "../../_ui/tiles.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { academyChannels } from "../../../../lib/domain/academy-layout";
import {
  instructorOnboardingSteps,
  type InstructorOnboardingStep,
} from "../../../../lib/domain/academy-instructor-application";

type Draft = {
  displayName: string;
  bio: string;
  location: string;
  channel: string;
  courseTitle: string;
  courseOutline: string;
  modules: string;
  payoutCountry: string;
  payoutAccountHolder: string;
  payoutConnected: boolean;
};
const empty: Draft = {
  displayName: "",
  bio: "",
  location: "",
  channel: "",
  courseTitle: "",
  courseOutline: "",
  modules: "",
  payoutCountry: "",
  payoutAccountHolder: "",
  payoutConnected: false,
};
const storageKey = "tngo.teach.onboarding";
const leadTokenKey = "tngo.teach.leadToken";
const stepPath = (slug: string) => `/academy/teach/onboarding/${slug}`;

export function TeachOnboarding({
  step,
  account,
}: {
  step: InstructorOnboardingStep;
  account: { name: string; email: string } | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(empty);
  const [status, setStatus] = useState<
    { kind: "idle" | "busy" | "done" } | { kind: "error"; message: string }
  >({ kind: "idle" });
  useEffect(() => {
    // Restore the draft after hydration; sessionStorage is not available on the server.
    try {
      const saved = sessionStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setDraft({ ...empty, ...(JSON.parse(saved) as Partial<Draft>) });
    } catch {
      /* storage unavailable */
    }
  }, []);
  const update = (patch: Partial<Draft>) =>
    setDraft((current) => {
      const next = { ...current, ...patch };
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  const index = instructorOnboardingSteps.findIndex((s) => s.slug === step);
  const previous = instructorOnboardingSteps[index - 1];
  const nextStep = instructorOnboardingSteps[index + 1];
  const returnTo = encodeURIComponent(stepPath("profile"));

  async function submit() {
    setStatus({ kind: "busy" });
    try {
      let leadToken = "";
      try {
        leadToken = sessionStorage.getItem(leadTokenKey) || "";
      } catch {
        /* storage unavailable */
      }
      const response = await fetch("/api/academy/instructor-onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...draft,
          modules: draft.modules.split("\n"),
          leadToken: leadToken || undefined,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { message?: string };
      if (!response.ok) return setStatus({ kind: "error", message: data.message ?? "Try again." });
      try {
        sessionStorage.removeItem(storageKey);
        sessionStorage.removeItem(leadTokenKey);
      } catch {
        /* storage unavailable */
      }
      setStatus({ kind: "done" });
    } catch {
      setStatus({ kind: "error", message: "Try again." });
    }
  }

  function next(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (nextStep) router.push(stepPath(nextStep.slug));
    else void submit();
  }

  return (
    <div className="taForm">
      <ol className="taSteps">
        {instructorOnboardingSteps.map((s, i) => (
          <li
            key={s.slug}
            className={i === index ? "isCurrent" : i < index ? "isDone" : undefined}
            aria-current={i === index ? "step" : undefined}
          >
            <Link href={stepPath(s.slug)}>
              <b>{i + 1}</b>
              <span>{s.name}</span>
            </Link>
          </li>
        ))}
      </ol>
      {status.kind === "done" ? (
        <div className="taForm" role="status">
          <h2>Application submitted</h2>
          <div className="taActions">
            <Link className="taBtn" href="/academy">
              Academy
            </Link>
          </div>
        </div>
      ) : (
        <form className="taForm" onSubmit={next}>
          <fieldset disabled={status.kind === "busy"}>
            {step === "account" && (
              <>
                <h2>Your account</h2>
                {account ? (
                  <div className="taAccount">
                    <b>{account.name}</b>
                    <span>{account.email}</span>
                  </div>
                ) : (
                  <div className="taActions">
                    <Link className="taBtn" href={`/sign-up?return_to=${returnTo}`}>
                      Create account
                    </Link>
                    <Link className="taBtn isGhost" href={`/sign-in?return_to=${returnTo}`}>
                      Sign in
                    </Link>
                  </div>
                )}
              </>
            )}
            {step === "profile" && (
              <>
                <h2>Your profile</h2>
                <label>
                  Display name
                  <input
                    value={draft.displayName}
                    onChange={(e) => update({ displayName: e.target.value })}
                    required
                    minLength={2}
                    maxLength={160}
                  />
                </label>
                <label>
                  Bio
                  <textarea
                    rows={5}
                    value={draft.bio}
                    onChange={(e) => update({ bio: e.target.value })}
                    required
                    minLength={10}
                    maxLength={4000}
                  />
                </label>
                <label>
                  Location
                  <input
                    value={draft.location}
                    onChange={(e) => update({ location: e.target.value })}
                    maxLength={160}
                  />
                </label>
              </>
            )}
            {step === "channel" && (
              <>
                <h2>Channel and first course</h2>
                <fieldset className="taChips">
                  <legend>Channel</legend>
                  {academyChannels.map((channel) => (
                    <label key={channel.slug} className="taChip">
                      <input
                        type="radio"
                        name="channel"
                        value={channel.slug}
                        checked={draft.channel === channel.slug}
                        onChange={() => update({ channel: channel.slug })}
                        required
                      />
                      <span>{channel.name}</span>
                    </label>
                  ))}
                </fieldset>
                <label>
                  Course title
                  <input
                    value={draft.courseTitle}
                    onChange={(e) => update({ courseTitle: e.target.value })}
                    required
                    minLength={3}
                    maxLength={160}
                  />
                </label>
                <label>
                  Outline
                  <textarea
                    rows={7}
                    value={draft.courseOutline}
                    onChange={(e) => update({ courseOutline: e.target.value })}
                    required
                    minLength={10}
                    maxLength={8000}
                  />
                </label>
                <label>
                  Modules
                  <textarea
                    rows={4}
                    value={draft.modules}
                    onChange={(e) => update({ modules: e.target.value })}
                    maxLength={6000}
                  />
                </label>
              </>
            )}
            {step === "payouts" && (
              <>
                <h2>Stripe payouts</h2>
                <label>
                  Payout country
                  <input
                    value={draft.payoutCountry}
                    onChange={(e) => update({ payoutCountry: e.target.value })}
                    maxLength={120}
                  />
                </label>
                <label>
                  Account holder
                  <input
                    value={draft.payoutAccountHolder}
                    onChange={(e) => update({ payoutAccountHolder: e.target.value })}
                    maxLength={160}
                  />
                </label>
                <button
                  type="button"
                  className="taBtn isGhost"
                  aria-pressed={draft.payoutConnected}
                  onClick={() => update({ payoutConnected: true })}
                >
                  {draft.payoutConnected ? "Connected" : "Connect Stripe"}
                </button>
              </>
            )}
            {step === "review" && (
              <>
                <h2>Review and submit</h2>
                <dl className="taReview">
                  <div>
                    <dt>Account</dt>
                    <dd>{account?.email ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>Display name</dt>
                    <dd>{draft.displayName || "—"}</dd>
                  </div>
                  <div>
                    <dt>Channel</dt>
                    <dd>{academyChannels.find((c) => c.slug === draft.channel)?.name ?? "—"}</dd>
                  </div>
                  <div>
                    <dt>Course title</dt>
                    <dd>{draft.courseTitle || "—"}</dd>
                  </div>
                  <div>
                    <dt>Payouts</dt>
                    <dd>{draft.payoutConnected ? "Connected" : "—"}</dd>
                  </div>
                </dl>
              </>
            )}
            {status.kind === "error" && (
              <p className="taError" role="alert">
                {status.message}
              </p>
            )}
            <div className="taActions">
              {previous && (
                <Link className="taBtn isGhost" href={stepPath(previous.slug)}>
                  Back
                </Link>
              )}
              <button className="taBtn" type="submit" disabled={step === "account" && !account}>
                {nextStep ? "Next" : "Submit"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </div>
  );
}
