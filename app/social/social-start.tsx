"use client";
import { Glyph } from "../ui/glyph";
import { useState, type ReactNode } from "react";
import type { SocialProfile } from "../../lib/domain/social";
import { socialApi, useSocialData } from "./social-data";
import { SOCIAL_SECTIONS } from "./social-chrome";

const STEPS = ["Your profile", "Your interests", "People to follow"] as const;

/** The words Social uses, explained once for people who are new to it. */
const VOCABULARY = [
  { term: "Flare", text: "A post, in words and photos." },
  { term: "Hit / Miss", text: "Like or dislike a Flare." },
  { term: "Flip", text: "Share a Flare with your followers." },
  { term: "Bunker", text: "Save a Flare to come back to." },
] as const;

/** First run of Social: what it is, and three short steps to a working profile. */
export function SocialStart({ step, children }: { step: 0 | 1 | 2; children: ReactNode }) {
  return (
    <main className="socialMain sc-start">
      <section className="sc-intro">
        <p className="sc-eyebrow">Welcome to TNGO Social</p>
        <h1 className="sc-startTitle">
          The conversation, <em>between verified shooters.</em>
        </h1>
        <p className="sc-startLead">
          Social is where TNGO members talk: post Flares, follow creators, instructors and brands,
          and message the people you follow back. Social is for TNGO members, and every member is
          verified.
        </p>
        <dl className="sc-vocab">
          {VOCABULARY.map((item) => (
            <div key={item.term}>
              <dt>{item.term}</dt>
              <dd>{item.text}</dd>
            </div>
          ))}
        </dl>
        <ul className="sc-sections">
          {SOCIAL_SECTIONS.map((section) => (
            <li key={section.key}>
              <strong>{section.key}</strong>
              <span>{section.text}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="sc-card" aria-labelledby="sc-step-title">
        <ol className="sc-steps" aria-label="Set up Social">
          {STEPS.map((label, index) => (
            <li
              key={label}
              data-state={index < step ? "done" : index === step ? "current" : "next"}
              aria-current={index === step ? "step" : undefined}
            >
              <span aria-hidden="true">{index < step ? <Glyph name="check" /> : index + 1}</span>
              {label}
            </li>
          ))}
        </ol>
        {children}
      </section>
    </main>
  );
}

/** Step 1: the name and bio other members see. */
export function ProfileStep({
  reload,
  channels = [],
}: {
  reload: () => void;
  channels?: Array<{ id: string; name: string; type: string }>;
}) {
  const [name, setName] = useState(""),
    [bio, setBio] = useState(""),
    [channelId, setChannelId] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <form
      className="sc-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
          await socialApi("me", { name, bio, channelId: channelId || undefined });
          location.assign("/social/onboarding");
        } catch (e) {
          setError((e as Error).message);
          reload();
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 id="sc-step-title">Create your profile</h2>
      <p className="sc-help">This is how you appear on your Flares and comments.</p>
      {channels.length > 0 && (
        <label className="sc-field">
          <span>Post as</span>
          <select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
            <option value="">Myself</option>
            {channels.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.type}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="sc-field">
        <span>Display name</span>
        <input
          autoComplete="nickname"
          required
          maxLength={80}
          value={name}
          placeholder="The name people see"
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="sc-field">
        <span>
          Bio <small>Optional · {500 - bio.length} characters left</small>
        </span>
        <textarea
          maxLength={500}
          rows={4}
          value={bio}
          placeholder="What you shoot, where, and what you want to talk about."
          onChange={(e) => setBio(e.target.value)}
        />
      </label>
      {error && (
        <p className="sc-alert" role="alert">
          {error}
        </p>
      )}
      <button className="sc-primary sc-wide" disabled={busy || !name.trim()}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}

/** Steps 2 and 3: interests, then accounts to follow. */
export function OnboardingSteps({ onStep }: { onStep?: (step: 1 | 2) => void }) {
  const { data, error, reload } = useSocialData("onboarding"),
    [step, setStep] = useState<1 | 2>(1),
    [selected, setSelected] = useState<string[] | null>(null),
    [following, setFollowing] = useState<Record<string, boolean>>({}),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState("");
  const interests = (data?.interests ?? []) as Array<{ id: string; label: string }>,
    choices = selected ?? (data?.selected as string[] | undefined) ?? [];
  const people = (data?.profiles ?? []) as Array<
    SocialProfile & { following?: number; verified?: number }
  >;
  async function next() {
    setBusy(true);
    setFailure("");
    try {
      await socialApi("onboarding", { interests: choices, done: step === 2 });
      if (step === 2) location.assign("/social");
      else {
        setStep(2);
        onStep?.(2);
        reload();
      }
    } catch (e) {
      setFailure((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function follow(person: (typeof people)[number]) {
    const on = !(following[person.id] ?? Boolean(person.following));
    setFollowing((state) => ({ ...state, [person.id]: on }));
    try {
      await socialApi("profiles/" + person.id + "/follow", { on });
    } catch (e) {
      setFollowing((state) => ({ ...state, [person.id]: !on }));
      setFailure((e as Error).message);
    }
  }
  return (
    <div className="sc-form">
      {step === 1 ? (
        <>
          <h2 id="sc-step-title">What are you into?</h2>
          <p className="sc-help">
            Pick up to five. We use them to suggest people for you to follow.
          </p>
          {!data && !error && (
            <p className="sc-help" role="status">
              Loading…
            </p>
          )}
          <div className="sc-chips" role="group" aria-label="Interests">
            {interests.map((interest) => {
              const on = choices.includes(interest.id);
              return (
                <button
                  type="button"
                  key={interest.id}
                  className="sc-chip"
                  aria-pressed={on}
                  disabled={!on && choices.length >= 5}
                  onClick={() =>
                    setSelected(
                      on ? choices.filter((v) => v !== interest.id) : [...choices, interest.id],
                    )
                  }
                >
                  {interest.label}
                </button>
              );
            })}
          </div>
          <p className="sc-count" aria-live="polite">
            {choices.length} of 5 chosen
          </p>
        </>
      ) : (
        <>
          <h2 id="sc-step-title">People to follow</h2>
          <p className="sc-help">
            Follow a few accounts so your Feed has something in it. Suggestions match your
            interests.
          </p>
          {people.length ? (
            <ul className="sc-people">
              {people.map((person) => {
                const on = following[person.id] ?? Boolean(person.following);
                return (
                  <li key={person.id}>
                    <span className="sc-personMark" aria-hidden="true">
                      {person.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="sc-personName">
                      <strong>{person.name}</strong>
                      <small>
                        {person.type ? person.type[0].toUpperCase() + person.type.slice(1) : ""}
                        {person.verified ? " · Verified" : ""}
                      </small>
                    </span>
                    <button
                      type="button"
                      className={on ? "sc-ghost" : "sc-primary"}
                      aria-pressed={on}
                      onClick={() => void follow(person)}
                    >
                      {on ? "Following" : "Follow"}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="sc-empty">
              No suggestions yet. Social is just opening, so you are one of its first members. You
              can find people any time in Discover.
            </p>
          )}
        </>
      )}
      {(failure || error) && (
        <p className="sc-alert" role="alert">
          {failure || "Social couldn't load. Try again."}
        </p>
      )}
      <div className="sc-stepActions">
        {step === 2 && (
          <button
            type="button"
            className="sc-ghost"
            onClick={() => {
              setStep(1);
              onStep?.(1);
            }}
          >
            Back
          </button>
        )}
        <button
          type="button"
          className="sc-primary sc-wide"
          disabled={busy || !data}
          onClick={() => void next()}
        >
          {busy ? "Saving…" : step === 1 ? "Continue" : "Go to my Feed"}
        </button>
      </div>
    </div>
  );
}

/** /social/onboarding with a profile: steps 2 and 3 inside the Social first-run screen. */
export function SocialOnboarding() {
  const [step, setStep] = useState<1 | 2>(1);
  return (
    <SocialStart step={step}>
      <OnboardingSteps onStep={setStep} />
    </SocialStart>
  );
}
