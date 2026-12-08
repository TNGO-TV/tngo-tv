"use client";
import Link from "next/link";
import { CONTENT_LIMITS, limitCounter } from "../../../lib/domain/content-limits";
import { COMMUNITY_INTERESTS, useCommunityProfile } from "./profile-form";
import { useCommunityVerification } from "./verification-panel";

const SIGN_IN = "/sign-in?return_to=%2Faccount%2Fcommunity";

/** /account/community: the member's private profile and identity review, on the dark TNGO system. */
export function CommunityView() {
  const member = useCommunityProfile();
  const review = useCommunityVerification();
  const { profile, setProfile } = member;
  const status = member.message || review.message;
  return (
    <main className="wl cm" id="main-content">
      <div className="wl-wrap">
        <header className="cm-head">
          <p className="wl-eyebrow">Your account</p>
          <h1>Profile and verification</h1>
          <p>
            Every TNGO member is a real, verified person. Set the name and interests other members
            see, then ask TNGO to review your identity.
          </p>
        </header>

        {status ? (
          <p className="cm-status" role="status">
            {status}
          </p>
        ) : null}

        <div className="cm-grid">
          <section className="cm-card" aria-labelledby="cm-profile-title">
            <p className="cm-step">01</p>
            <h2 id="cm-profile-title">Your profile</h2>
            {profile ? (
              <form
                className="cm-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void member.save();
                }}
              >
                <label className="cm-field">
                  <span>Display name</span>
                  <input
                    maxLength={CONTENT_LIMITS.displayName.max}
                    autoComplete="nickname"
                    value={profile.displayName}
                    disabled={member.busy}
                    onChange={(event) =>
                      setProfile({ ...profile, displayName: event.target.value })
                    }
                  />
                </label>
                <fieldset className="cm-interests" disabled={member.busy}>
                  <legend>
                    Interests <span>Choose up to five</span>
                  </legend>
                  <div>
                    {COMMUNITY_INTERESTS.map((interest) => {
                      const checked = profile.interests.includes(interest.id);
                      return (
                        <label key={interest.id} data-checked={checked ? "true" : undefined}>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!checked && profile.interests.length >= 5}
                            onChange={(event) =>
                              setProfile({
                                ...profile,
                                interests: event.target.checked
                                  ? [...profile.interests, interest.id]
                                  : profile.interests.filter((id) => id !== interest.id),
                              })
                            }
                          />
                          <span>{interest.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
                <label className="cm-field">
                  <span>
                    Bio <small>(optional)</small>
                  </span>
                  <textarea
                    rows={4}
                    maxLength={CONTENT_LIMITS.bio.max}
                    value={profile.bio}
                    disabled={member.busy}
                    onChange={(event) => setProfile({ ...profile, bio: event.target.value })}
                  />
                  <small className="cm-count" aria-live="polite">
                    {limitCounter("bio", profile.bio)}
                  </small>
                </label>
                <p className="cm-note">
                  Private to you. Your profile is not listed in a member directory.{" "}
                  <Link prefetch={false} href="/legal/privacy">
                    How we handle your information
                  </Link>
                </p>
                <div className="cm-actions">
                  <button
                    type="submit"
                    className="wl-btn"
                    disabled={member.busy || member.conflict}
                  >
                    {member.busy ? "Saving…" : "Save profile"}
                  </button>
                  {member.conflict ? (
                    <button
                      type="button"
                      className="wl-btn wl-btnGhost"
                      onClick={() => void member.reloadProfile()}
                    >
                      Reload saved profile
                    </button>
                  ) : null}
                </div>
              </form>
            ) : member.signedOut ? (
              <div className="cm-actions">
                <p className="cm-note">Sign in to set up your profile.</p>
                <a className="wl-btn" href={SIGN_IN}>
                  Sign in
                </a>
              </div>
            ) : (
              <div className="cm-actions">
                <p className="cm-note">
                  {member.busy ? "Loading your profile…" : "Your profile could not be loaded."}
                </p>
                {!member.busy && (
                  <button
                    type="button"
                    className="wl-btn wl-btnGhost"
                    onClick={() => void member.reloadProfile()}
                  >
                    Try again
                  </button>
                )}
              </div>
            )}
          </section>

          <section className="cm-card" aria-labelledby="cm-verify-title">
            <p className="cm-step">02</p>
            <h2 id="cm-verify-title">Verification</h2>
            {review.signedOut ? (
              <>
                <p className="cm-note">Sign in to see your identity review.</p>
                <a className="wl-btn" href={SIGN_IN}>
                  Sign in to request verification
                </a>
              </>
            ) : (
              <>
                <p className="cm-reviewTitle" data-state={review.verification?.status}>
                  {review.copy?.title ??
                    (review.busy
                      ? "Loading your review status…"
                      : "Your review status is unavailable right now.")}
                </p>
                {review.copy ? <p className="cm-note">{review.copy.detail}</p> : null}
                <div className="cm-actions">
                  <button
                    type="button"
                    className="wl-btn"
                    disabled={!review.canRequest || review.busy}
                    onClick={() => void review.requestReview()}
                  >
                    Request verification
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
