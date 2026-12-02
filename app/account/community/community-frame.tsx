"use client";
import Link from "next/link";
import {
  FigmaLayoutView,
  type LayoutNode,
  type RouteLayouts,
} from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import { COMMUNITY_INTERESTS, useCommunityProfile } from "./profile-form";
import { useCommunityVerification } from "./verification-panel";
import layouts from "../../figma-layouts/data/account--community.json";
import { CONTENT_LIMITS, limitCounter } from "../../../lib/domain/content-limits";

const frames = layouts as unknown as RouteLayouts;
const SIGN_IN = "/sign-in?return_to=%2Faccount%2Fcommunity";

/** /account/community (frames 360:4932, 360:4997 and 360:5047). Display name and Interests are the live
 * profile; the interest choices and an optional introduction sit above Save profile; the
 * Verification card shows the member's own review status and Request verification. */
export function CommunityFrame() {
  const member = useCommunityProfile();
  const review = useCommunityVerification();
  const { profile, setProfile } = member;
  const labels = new Map<string, string>(
    COMMUNITY_INTERESTS.map((interest) => [interest.id, interest.label]),
  );
  const bindings = bindDevices(frames, (tree, set) => {
    const card = tree.section("Community profile");
    if (card) {
      const [name, interests] = tree
        .children(card)
        .filter((node: LayoutNode) => tree.base(node) === "Input");
      set(name, {
        element: (
          <input
            className="figmaBoundInput communityFrameName"
            aria-label="Display name"
            maxLength={CONTENT_LIMITS.displayName.max}
            autoComplete="nickname"
            value={profile?.displayName ?? ""}
            disabled={!profile || member.busy}
            onChange={(event) =>
              profile && setProfile({ ...profile, displayName: event.target.value })
            }
          />
        ),
      });
      set(interests, {
        element: (
          <>
            <button
              type="button"
              className="communityFramePicker"
              popoverTarget="community-profile-options"
              aria-label="Edit interests and bio"
              disabled={!profile || member.busy}
            >
              <span className="communityFrameSummary">
                {profile?.interests.length
                  ? profile.interests.map((id) => labels.get(id) ?? id).join(" · ")
                  : "Choose up to five"}
              </span>
            </button>
            {profile && (
              <section
                id="community-profile-options"
                popover="auto"
                className="communityFrameOptions"
                aria-label="Interests and bio"
              >
                <div className="communityFrameActions">
                  <fieldset disabled={member.busy}>
                    <legend>
                      Your interests <span>Choose up to five</span>
                    </legend>
                    <div className="communityInterests">
                      {COMMUNITY_INTERESTS.map((interest) => (
                        <label key={interest.id}>
                          <input
                            type="checkbox"
                            checked={profile.interests.includes(interest.id)}
                            disabled={
                              !profile.interests.includes(interest.id) &&
                              profile.interests.length >= 5
                            }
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
                      ))}
                    </div>
                  </fieldset>
                  <label className="communityFrameBio">
                    Bio <span>(optional)</span>
                    <textarea
                      rows={3}
                      maxLength={CONTENT_LIMITS.bio.max}
                      value={profile.bio}
                      disabled={member.busy}
                      onChange={(event) => setProfile({ ...profile, bio: event.target.value })}
                    />
                    <span className="communityFrameCount" aria-live="polite">
                      {limitCounter("bio", profile.bio)}
                    </span>
                  </label>
                  <p className="communityFramePrivacy">
                    Private to you. Your profile is not listed in a member directory or visible to
                    other members. <Link href="/legal/privacy">How we handle your information</Link>
                  </p>
                  <button
                    className="communityFrameButton"
                    type="button"
                    popoverTarget="community-profile-options"
                    popoverTargetAction="hide"
                  >
                    Done
                  </button>
                </div>
              </section>
            )}
          </>
        ),
      });
      const save = tree
        .find(card, "Button")
        .find((node) => tree.textIn(node)?.text === "Save profile");
      const actions = save?.parent ? tree.byId.get(save.parent) : undefined;
      set(actions, {
        grow: true,
        element: (
          <div className="communityFrameActions">
            {profile ? (
              <>
                <button
                  type="button"
                  className="communityFrameButton"
                  disabled={member.busy || member.conflict}
                  onClick={() => void member.save()}
                >
                  {member.busy ? "Saving…" : "Save profile"}
                </button>
                {member.conflict ? (
                  <button
                    type="button"
                    className="communityFrameButton isQuiet"
                    onClick={() => void member.reloadProfile()}
                  >
                    Reload saved profile
                  </button>
                ) : null}
              </>
            ) : member.signedOut ? (
              <a className="communityFrameButton" href={SIGN_IN}>
                Sign in
              </a>
            ) : (
              <button
                type="button"
                className="communityFrameButton"
                disabled={member.busy}
                onClick={() => void member.reloadProfile()}
              >
                {member.busy ? "Loading…" : "Try again"}
              </button>
            )}
          </div>
        ),
      });
    }
    const verification = tree.section("Verification");
    if (verification) {
      set(
        tree
          .children(verification)
          .find((node: LayoutNode) => node.text?.startsWith("Verification status")),
        {
          grow: true,
          element: (
            <span className="figmaProse">
              {review.signedOut
                ? "Sign in to see your identity review."
                : review.copy
                  ? `${review.copy.title} ${review.copy.detail}`
                  : review.busy
                    ? "Loading your review status…"
                    : "Your review status is unavailable right now."}
            </span>
          ),
        },
      );
      const request = tree
        .find(verification, "Button")
        .find((node) => tree.textIn(node)?.text === "Request verification");
      if (review.signedOut)
        set(request, { href: SIGN_IN, label: "Sign in to request verification" });
      else
        set(request, {
          onClick: () => void review.requestReview(),
          disabled: !review.canRequest || review.busy,
          label: "Request verification",
        });
    }
    bindFooter(tree, set);
  });
  const status = member.message || review.message;
  return (
    <>
      {status ? (
        <div className="figmaExactStatus" role="status">
          {status}
        </div>
      ) : null}
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </>
  );
}
