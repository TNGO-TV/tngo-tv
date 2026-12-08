"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { academyChannels } from "../../../../lib/domain/academy-layout";
import { hasCustomerSession } from "../../../../lib/client/customer-session";
import {
  instructorOnboardingSteps,
  type InstructorOnboardingStep,
} from "../../../../lib/domain/academy-instructor-application";

const START = "/academy/teach/onboarding";
const storageKey = "tngo.teach.onboarding";
const leadTokenKey = "tngo.teach.leadToken";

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
};
type Account = { name: string; email: string } | null;
type Status = { kind: "idle" | "busy" | "done" } | { kind: "error"; message: string };

export const stepPath = (slug: InstructorOnboardingStep) =>
  slug === "account" ? START : `${START}/${slug}`;

/** One field of a step: a text input, a text area, or a control of its own. */
type Field = {
  label: string;
  name?: keyof Draft;
  multiline?: boolean;
  required?: boolean;
  element?: ReactNode;
};

function fieldsFor(step: InstructorOnboardingStep, draft: Draft, account: Account): Field[] {
  const readOnly = (label: string, value: string): Field => ({
    label,
    element: <input className="tv-input" aria-label={label} value={value} readOnly />,
  });
  switch (step) {
    case "profile":
      return [
        { label: "Display name", name: "displayName", required: true },
        { label: "Biography", name: "bio", multiline: true, required: true },
        { label: "Location", name: "location" },
      ];
    case "channel":
      return [
        {
          label: "Channel",
          element: (
            <select
              className="tv-select w-full"
              name="channel"
              aria-label="Channel"
              defaultValue={draft.channel}
              required
            >
              <option value="" disabled />
              {academyChannels.map((channel) => (
                <option key={channel.slug} value={channel.slug}>
                  {channel.name}
                </option>
              ))}
            </select>
          ),
        },
        { label: "Course title", name: "courseTitle", required: true },
        { label: "Outline", name: "courseOutline", multiline: true, required: true },
        { label: "Modules", name: "modules", multiline: true },
      ];
    case "payouts":
      return [
        { label: "Payout country", name: "payoutCountry" },
        { label: "Account holder", name: "payoutAccountHolder" },
      ];
    case "review":
      return [
        readOnly("Account", account?.email ?? ""),
        readOnly("Display name", draft.displayName),
        readOnly("Channel", academyChannels.find((c) => c.slug === draft.channel)?.name ?? ""),
        readOnly("Course title", draft.courseTitle),
        readOnly("Payout country", draft.payoutCountry),
      ];
    default:
      return [];
  }
}

/** /academy/teach/onboarding (the member's account) and its Profile, Channel, Payouts and
 * Review steps. The draft is kept in session storage until the application is submitted. */
export function TeachOnboarding({
  step,
  account,
}: {
  step: InstructorOnboardingStep;
  account: Account;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(empty);
  const [restored, setRestored] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [application, setApplication] = useState("");
  useEffect(() => {
    // Restore the draft after hydration; sessionStorage is not available on the server.
    try {
      const saved = sessionStorage.getItem(storageKey);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setDraft({ ...empty, ...(JSON.parse(saved) as Partial<Draft>) });
    } catch {
      /* storage unavailable */
    }
    setRestored(true);
  }, []);
  useEffect(() => {
    // Only a signed-in member has an application to look up (no request while signed out).
    if (step === "account" || !hasCustomerSession()) return;
    let live = true;
    fetch("/api/academy/instructor-onboarding", { cache: "no-store" })
      .then(
        (response) =>
          (response.ok ? response.json() : null) as Promise<{
            application?: { stageName?: string; status?: string } | null;
          } | null>,
      )
      .then((data) => {
        const found = data?.application;
        if (live && found) setApplication(found.stageName || found.status || "");
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [step]);

  const index = instructorOnboardingSteps.findIndex((s) => s.slug === step);
  const previous = instructorOnboardingSteps[index - 1];
  const nextStep = instructorOnboardingSteps[index + 1];

  function save(patch: Partial<Draft>) {
    const next = { ...draft, ...patch };
    setDraft(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    return next;
  }

  async function submit(current: Draft) {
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
          ...current,
          modules: current.modules.split("\n"),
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

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const patch: Partial<Draft> = {};
    for (const key of Object.keys(empty) as Array<keyof Draft>) {
      const value = form.get(key);
      if (typeof value === "string") patch[key] = value;
    }
    const current = save(patch);
    if (nextStep) router.push(stepPath(nextStep.slug));
    else void submit(current);
  }

  const fields = step === "account" ? [] : fieldsFor(step, draft, account);
  const message =
    status.kind === "done"
      ? "Application submitted."
      : status.kind === "error"
        ? status.message
        : status.kind === "busy"
          ? "Saving…"
          : application;
  const name = instructorOnboardingSteps[index]?.name ?? "";
  return (
    <main id="main-content" className="tv-surface">
      <section className="tv-section">
        <div className="tv-container tv-container--narrow">
          <p className="tv-eyebrow">Instructor onboarding</p>
          <h1 className="tv-h1">Teach on TNGO</h1>
          <nav aria-label="Onboarding steps" className="mt-8">
            <ol className="flex flex-wrap gap-2">
              {instructorOnboardingSteps.map((item, at) => (
                <li key={item.slug}>
                  <Link
                    href={stepPath(item.slug)}
                    className="tv-chip"
                    aria-current={item.slug === step ? "step" : undefined}
                  >
                    <span className="tv-mono mr-2 text-[11px]">
                      {String(at + 1).padStart(2, "0")}
                    </span>
                    {item.name}
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
        </div>
      </section>
      <section className="tv-section">
        <div className="tv-container tv-container--narrow">
          {step === "account" ? (
            <div className="tv-panel tv-form">
              <h2 className="tv-h2">Account</h2>
              <div className="tv-pair">
                <label className="tv-field">
                  Name
                  <input className="tv-input" value={account?.name ?? ""} readOnly />
                </label>
                <label className="tv-field">
                  Email
                  <input className="tv-input" value={account?.email ?? ""} readOnly />
                </label>
              </div>
              <div className="tv-actions">
                <Link
                  className="tv-btn-lime"
                  href={
                    account
                      ? stepPath("profile")
                      : `/sign-up?return_to=${encodeURIComponent(stepPath("profile"))}`
                  }
                >
                  Continue
                </Link>
              </div>
            </div>
          ) : (
            <form
              key={restored ? "draft" : "empty"}
              className="tv-panel tv-form"
              onSubmit={onSubmit}
              aria-labelledby="onboarding-step"
            >
              <h2 id="onboarding-step" className="tv-h2">
                {name}
              </h2>
              {fields.map((field) => (
                <label key={field.label} className="tv-field">
                  {field.label}
                  {field.element ??
                    (field.multiline ? (
                      <textarea
                        className="tv-input"
                        name={field.name}
                        defaultValue={draft[field.name!]}
                        required={field.required}
                        rows={5}
                      />
                    ) : (
                      <input
                        className="tv-input"
                        name={field.name}
                        defaultValue={draft[field.name!]}
                        required={field.required}
                      />
                    ))}
                </label>
              ))}
              {message ? (
                <p className="tv-status" role={status.kind === "error" ? "alert" : "status"}>
                  {message}
                </p>
              ) : null}
              {status.kind !== "done" ? (
                <div className="tv-actions">
                  {previous ? (
                    <Link className="tv-btn-ghost" href={stepPath(previous.slug)}>
                      Back
                    </Link>
                  ) : null}
                  <button className="tv-btn-lime" type="submit" disabled={status.kind === "busy"}>
                    {nextStep ? "Save and continue" : "Submit"}
                  </button>
                </div>
              ) : null}
            </form>
          )}
        </div>
      </section>
    </main>
  );
}
