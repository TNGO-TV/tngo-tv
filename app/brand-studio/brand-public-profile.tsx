"use client";

import { FormEvent, useEffect, useState } from "react";
import { ChannelIdentityReviewPanel } from "./channel-identity-review";
import { CHANNEL_ARTWORK_SPECS } from "../../lib/domain/channel-studio";
import "./studio-tools.css";

type Recipient = { id: string; label: string; email: string };
type Draft = {
  services?: Array<{ title: string; description: string; url: string }>;
  websiteUrl?: string;
  buyUrl?: string;
  catalogueUrl?: string;
  manualsUrl?: string;
  social?: Partial<Record<"instagram" | "youtube" | "x" | "facebook", string>>;
  updates?: Array<{ title: string; description: string; url: string; kind: string }>;
  userExperienceVideoIds?: string[];
  description: string;
  officialContactUrl: string;
  recipients: Recipient[];
};
type Profile = {
  channel?: { id: string; slug: string; version: number; verificationStatus: string };
  version: number;
  status: string;
  draft: Draft;
  published: boolean;
  artwork: Array<{ slot: string; ready: boolean }>;
};
type Payload = { profile?: Profile; message?: string; error?: string | { message?: string } };
const blankDraft: Draft = { description: "", officialContactUrl: "", recipients: [] };

async function readProfile(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });
  let payload: Payload = {};
  try {
    payload = (await response.json()) as Payload;
  } catch {
    /* Use a safe status message for non-JSON failures. */
  }
  if (!response.ok || !payload.profile) {
    const detail =
      payload.message || (typeof payload.error === "object" ? payload.error.message : "");
    throw Object.assign(
      new Error(
        detail ||
          "The public profile could not be loaded or saved. Your changes remain in this form.",
      ),
      { status: response.status },
    );
  }
  return payload.profile;
}

export default function BrandPublicProfile({
  channelSlug,
  canEdit,
  isOwner,
  officialChannelDisclosure = "",
  profileKind = "brand",
  identityVerified = false,
  onDraftSaved,
}: {
  channelSlug: string;
  canEdit: boolean;
  isOwner: boolean;
  officialChannelDisclosure?: string;
  profileKind?: "brand" | "creator" | "business";
  identityVerified?: boolean;
  onDraftSaved?: () => void;
}) {
  const isCreator = profileKind === "creator";
  const isBusiness = profileKind === "business";
  const isIndependent = profileKind !== "brand";
  const [profile, setProfile] = useState<Profile | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [disclosure, setDisclosure] = useState(officialChannelDisclosure);
  const [reviewed, setReviewed] = useState(false);
  const [withdrawConfirmed, setWithdrawConfirmed] = useState(false);
  const [busy, setBusy] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stale, setStale] = useState(false);
  const [publicVideos, setPublicVideos] = useState<Array<{ id: string; title: string }>>([]);
  const [videoError, setVideoError] = useState(false);
  const published = profile?.published === true;
  const identityReady = profile?.channel
    ? profile.channel.verificationStatus === "verified"
    : identityVerified;
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/${isBusiness ? "business-profile" : isCreator ? "creator-profile" : "public-profile"}`;

  useEffect(() => {
    const controller = new AbortController();
    void readProfile(endpoint, { signal: controller.signal })
      .then((value) => {
        if (controller.signal.aborted) return;
        setProfile(value);
        setDraft(value.draft);
        setBusy("");
      })
      .catch((reason) => {
        if (controller.signal.aborted) return;
        if (
          reason &&
          typeof reason === "object" &&
          "status" in reason &&
          (reason.status === 401 || reason.status === 403)
        ) {
          setProfile(null);
          setDraft(blankDraft);
          setDisclosure("");
          setReviewed(false);
          setWithdrawConfirmed(false);
          setNotice("");
          setStale(false);
        }
        setError(
          reason instanceof Error ? reason.message : "The public profile could not be loaded.",
        );
        setBusy("");
      });
    return () => controller.abort();
  }, [endpoint]);

  useEffect(() => {
    // Public delivery intentionally excludes unpublished profiles and private assets.
    if (isIndependent || !published) return;
    const controller = new AbortController();
    fetch(`/api/v1/channels/${encodeURIComponent(channelSlug)}/official-media`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        return response.json() as Promise<{
          items: Array<{
            id: string;
            title: string;
            mediaKind: string;
            playbackStatus: string;
            shortForm?: boolean;
          }>;
        }>;
      })
      .then((value) => {
        if (!controller.signal.aborted) {
          setVideoError(false);
          setPublicVideos(
            value.items.filter(
              (item: { mediaKind: string; playbackStatus: string; shortForm?: boolean }) =>
                item.mediaKind === "video" && item.playbackStatus === "ready" && !item.shortForm,
            ),
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setVideoError(true);
      });
    return () => controller.abort();
  }, [channelSlug, isIndependent, published]);

  const dirty = Boolean(profile && JSON.stringify(draft) !== JSON.stringify(profile.draft));
  const requiredArtwork = CHANNEL_ARTWORK_SPECS.filter((spec) => spec.required);
  const artworkReady = requiredArtwork.every((spec) =>
    profile?.artwork.some((item) => item.slot === spec.slot && item.ready),
  );

  function change(next: Draft) {
    setDraft(next);
    setReviewed(false);
    setNotice("");
  }
  function recipient(index: number, field: keyof Recipient, value: string) {
    change({
      ...draft,
      recipients: draft.recipients.map((item, i) =>
        i === index ? { ...item, [field]: value } : item,
      ),
    });
  }
  function failed(reason: unknown) {
    if (
      reason &&
      typeof reason === "object" &&
      "status" in reason &&
      (reason.status === 401 || reason.status === 403)
    ) {
      setProfile(null);
      setDraft(blankDraft);
      setDisclosure("");
      setReviewed(false);
      setWithdrawConfirmed(false);
      setNotice("");
      setStale(false);
      setError(
        reason instanceof Error
          ? reason.message
          : "Your access changed. Sign in or refresh this profile to continue.",
      );
    } else if (
      reason &&
      typeof reason === "object" &&
      "status" in reason &&
      reason.status === 409
    ) {
      setStale(true);
      setError(
        "The saved profile changed. Refresh the saved version below, compare it with your retained draft, then save again.",
      );
    } else
      setError(
        reason instanceof Error
          ? reason.message
          : "The request failed. Your draft remains in this form.",
      );
  }
  async function refresh() {
    setBusy("refresh");
    setError("");
    setReviewed(false);
    try {
      const value = await readProfile(endpoint);
      setProfile(value);
      if (!profile) setDraft(value.draft);
      setStale(false);
      setNotice(
        profile
          ? "Saved version refreshed. Your form entries were retained; compare them before saving."
          : "Profile loaded.",
      );
    } catch (reason) {
      failed(reason);
    } finally {
      setBusy("");
    }
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || busy || stale || !canEdit) return;
    if (new Set(draft.recipients.map((item) => item.id)).size !== draft.recipients.length) {
      setError("Each contact route needs a unique identifier.");
      return;
    }
    setBusy("save");
    setError("");
    setNotice("");
    setReviewed(false);
    try {
      const value = await readProfile(endpoint, {
        method: "POST",
        body: JSON.stringify({ ...draft, expectedVersion: profile.version }),
      });
      setProfile(value);
      setDraft(value.draft);
      onDraftSaved?.();
      setNotice("Draft saved. The owner can review this version for publication.");
    } catch (reason) {
      failed(reason);
    } finally {
      setBusy("");
    }
  }
  async function decide(action: "publish" | "withdraw") {
    if (!profile || busy || stale || !isOwner) return;
    if (
      action === "publish" &&
      (dirty ||
        !reviewed ||
        !artworkReady ||
        !disclosure.trim() ||
        (isIndependent && !identityReady))
    )
      return;
    if (action === "withdraw" && !withdrawConfirmed) return;
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const value = await readProfile(
        `/api/studio/${isBusiness ? "business-public-profiles" : isCreator ? "creator-public-profiles" : "brand-public-profiles"}/${encodeURIComponent(channelSlug)}`,
        {
          method: "POST",
          body: JSON.stringify({
            action,
            expectedVersion: profile.version,
            ...(action === "publish" ? { officialChannelDisclosure: disclosure } : {}),
          }),
        },
      );
      setProfile(value);
      setReviewed(false);
      setWithdrawConfirmed(false);
      setNotice(action === "publish" ? "Reviewed profile published." : "Public profile withdrawn.");
    } catch (reason) {
      failed(reason);
    } finally {
      setBusy("");
    }
  }

  return (
    <section aria-labelledby="brand-public-profile-heading">
      <div className="studioActions">
        <h2 id="brand-public-profile-heading">Public profile</h2>
        <p>
          {profile
            ? `${profile.status} · version ${profile.version}`
            : busy
              ? "Loading profile"
              : "Profile unavailable"}
        </p>
      </div>
      <p>
        {isIndependent
          ? "Save your introduction, public links and updates for owner review. Identity verification and approved artwork are required before publication."
          : "Save a description and official contact routes for owner review. Recipient email addresses stay inside Operations."}
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <button type="button" disabled={Boolean(busy)} onClick={() => void refresh()}>
        {busy === "refresh" ? "Refreshing…" : "Refresh saved version and artwork"}
      </button>
      {profile && (
        <>
          <form onSubmit={save}>
            <fieldset disabled={!canEdit || Boolean(busy)}>
              {!isIndependent && profile.version === 0 && (
                <label>
                  Description
                  <textarea
                    required
                    maxLength={600}
                    value={draft.description}
                    onChange={(event) => change({ ...draft, description: event.target.value })}
                  />
                </label>
              )}
              <label>
                {isIndependent ? "Public contact page (optional)" : "Official contact page"}
                <input
                  type="url"
                  pattern="https://.*"
                  maxLength={2000}
                  required={!isIndependent}
                  value={draft.officialContactUrl}
                  onChange={(event) => change({ ...draft, officialContactUrl: event.target.value })}
                />
              </label>
              <label>
                {isIndependent ? "Website (optional)" : "Website"}
                <input
                  type="url"
                  pattern="https://.*"
                  maxLength={2000}
                  value={draft.websiteUrl ?? ""}
                  onChange={(event) => change({ ...draft, websiteUrl: event.target.value })}
                  placeholder={
                    isIndependent ? "https://your-website.com" : "https://brand-website.com"
                  }
                />
              </label>
              {!isIndependent && (
                <fieldset>
                  <legend>Header buttons</legend>
                  <p>
                    Shown beside Follow on the brand page. Leave a link empty to hide its button.
                  </p>
                  {(
                    [
                      ["buyUrl", "Buy Now", "https://brand-website.com/shop"],
                      ["catalogueUrl", "Catalogue", "https://brand-website.com/catalogue.pdf"],
                      ["manualsUrl", "Product Manuals", "https://brand-website.com/manuals"],
                    ] as const
                  ).map(([key, label, placeholder]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="url"
                        pattern="https://.*"
                        maxLength={2000}
                        value={draft[key] ?? ""}
                        onChange={(event) => change({ ...draft, [key]: event.target.value })}
                        placeholder={placeholder}
                      />
                    </label>
                  ))}
                </fieldset>
              )}
              {!isIndependent && (
                <fieldset>
                  <legend>Social links</legend>
                  {(
                    [
                      ["instagram", "Instagram", "https://www.instagram.com/yourname"],
                      ["youtube", "YouTube", "https://www.youtube.com/@yourname"],
                      ["x", "X", "https://x.com/yourname"],
                      ["facebook", "Facebook", "https://www.facebook.com/yourname"],
                    ] as const
                  ).map(([key, label, placeholder]) => (
                    <label key={key}>
                      {label}
                      <input
                        type="url"
                        pattern="https://.*"
                        maxLength={2000}
                        value={draft.social?.[key] ?? ""}
                        onChange={(event) =>
                          change({
                            ...draft,
                            social: { ...draft.social, [key]: event.target.value },
                          })
                        }
                        placeholder={placeholder}
                      />
                    </label>
                  ))}
                </fieldset>
              )}
              {!isIndependent && (
                <fieldset>
                  <legend>User Experiences</legend>
                  <p>
                    Select up to three approved customer videos. Confirm the contributor’s
                    permission before publishing.
                  </p>
                  {!published && (
                    <p role="status">
                      Released customer videos will be available after this public profile is
                      published. Saved selections are retained.
                    </p>
                  )}
                  {published && videoError && (
                    <p role="alert">
                      The video list could not load. Saved selections are retained.
                    </p>
                  )}
                  {(published ? publicVideos : []).map((video) => (
                    <label key={video.id}>
                      <input
                        type="checkbox"
                        checked={Boolean(draft.userExperienceVideoIds?.includes(video.id))}
                        disabled={
                          !draft.userExperienceVideoIds?.includes(video.id) &&
                          (draft.userExperienceVideoIds?.length ?? 0) >= 3
                        }
                        onChange={(event) =>
                          change({
                            ...draft,
                            userExperienceVideoIds: event.target.checked
                              ? [...(draft.userExperienceVideoIds ?? []), video.id]
                              : draft.userExperienceVideoIds?.filter((id) => id !== video.id),
                          })
                        }
                      />
                      {video.title}
                    </label>
                  ))}
                </fieldset>
              )}

              {isBusiness && (
                <fieldset>
                  <legend>Products &amp; services</legend>
                  {(draft.services ?? []).map((service, index) => (
                    <div className="studioNotice" key={index}>
                      <label>
                        Product or service title
                        <input
                          required
                          maxLength={100}
                          value={service.title}
                          onChange={(event) =>
                            change({
                              ...draft,
                              services: draft.services?.map((item, i) =>
                                i === index ? { ...item, title: event.target.value } : item,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        Product or service description
                        <textarea
                          required
                          maxLength={600}
                          value={service.description}
                          onChange={(event) =>
                            change({
                              ...draft,
                              services: draft.services?.map((item, i) =>
                                i === index ? { ...item, description: event.target.value } : item,
                              ),
                            })
                          }
                        />
                      </label>
                      <label>
                        Product or service destination
                        <input
                          required
                          type="url"
                          pattern="https://.*"
                          maxLength={2000}
                          value={service.url}
                          onChange={(event) =>
                            change({
                              ...draft,
                              services: draft.services?.map((item, i) =>
                                i === index ? { ...item, url: event.target.value } : item,
                              ),
                            })
                          }
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          change({
                            ...draft,
                            services: draft.services?.filter((_, i) => i !== index),
                          })
                        }
                      >
                        Remove product or service {index + 1}
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={(draft.services?.length ?? 0) >= 12}
                    onClick={() =>
                      change({
                        ...draft,
                        services: [
                          ...(draft.services ?? []),
                          { title: "", description: "", url: "" },
                        ],
                      })
                    }
                  >
                    Add product or service
                  </button>
                </fieldset>
              )}
              <fieldset>
                <legend>
                  {isBusiness
                    ? "Business stories and updates"
                    : isCreator
                      ? "Creator updates"
                      : "News, launches and specials"}
                </legend>
                {(draft.updates ?? []).map((update, index) => (
                  <div className="studioNotice" key={index}>
                    <label>
                      Type
                      <select
                        value={update.kind}
                        onChange={(event) =>
                          change({
                            ...draft,
                            updates: draft.updates?.map((item, i) =>
                              i === index ? { ...item, kind: event.target.value } : item,
                            ),
                          })
                        }
                      >
                        {["News", "Launch", "Special"].map((kind) => (
                          <option key={kind}>{kind}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Title
                      <input
                        required
                        maxLength={100}
                        value={update.title}
                        onChange={(event) =>
                          change({
                            ...draft,
                            updates: draft.updates?.map((item, i) =>
                              i === index ? { ...item, title: event.target.value } : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Text
                      <textarea
                        required
                        maxLength={300}
                        value={update.description}
                        onChange={(event) =>
                          change({
                            ...draft,
                            updates: draft.updates?.map((item, i) =>
                              i === index ? { ...item, description: event.target.value } : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <label>
                      Destination
                      <input
                        required
                        type="url"
                        pattern="https://.*"
                        value={update.url}
                        onChange={(event) =>
                          change({
                            ...draft,
                            updates: draft.updates?.map((item, i) =>
                              i === index ? { ...item, url: event.target.value } : item,
                            ),
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        change({ ...draft, updates: draft.updates?.filter((_, i) => i !== index) })
                      }
                    >
                      Remove update
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={(draft.updates?.length ?? 0) >= 3}
                  onClick={() =>
                    change({
                      ...draft,
                      updates: [
                        ...(draft.updates ?? []),
                        { title: "", description: "", url: "", kind: "News" },
                      ],
                    })
                  }
                >
                  Add update
                </button>
              </fieldset>
              <fieldset>
                <legend>
                  {isIndependent ? "Private contact routes (optional)" : "Official contact routes"}
                </legend>
                {isIndependent && (
                  <p>
                    These email addresses remain private and are not displayed on your public
                    profile.
                  </p>
                )}
                {draft.recipients.map((item, index) => (
                  <div className="studioSplit" key={index}>
                    <label>
                      Route identifier
                      <input
                        required
                        pattern="[a-z0-9]+(-[a-z0-9]+)*"
                        maxLength={64}
                        value={item.id}
                        onChange={(event) => recipient(index, "id", event.target.value)}
                      />
                    </label>
                    <label>
                      Visitor-facing label
                      <input
                        required
                        maxLength={120}
                        value={item.label}
                        onChange={(event) => recipient(index, "label", event.target.value)}
                      />
                    </label>
                    <label>
                      Private recipient email
                      <input
                        required
                        type="email"
                        maxLength={254}
                        value={item.email}
                        onChange={(event) => recipient(index, "email", event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        change({
                          ...draft,
                          recipients: draft.recipients.filter((_, i) => i !== index),
                        })
                      }
                    >
                      Remove route {index + 1}
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={draft.recipients.length >= 10}
                  onClick={() =>
                    change({
                      ...draft,
                      recipients: [...draft.recipients, { id: "", label: "", email: "" }],
                    })
                  }
                >
                  Add contact route
                </button>
              </fieldset>
              <button
                type="submit"
                disabled={stale || (!isIndependent && draft.recipients.length === 0)}
              >
                {busy === "save" ? "Saving draft…" : "Save profile draft"}
              </button>
            </fieldset>
          </form>
          {!canEdit && <p>Viewer access can inspect the profile but cannot change it.</p>}
          {dirty && (
            <details>
              <summary>Compare with saved version {profile.version}</summary>
              <p>{profile.draft.description}</p>
              <p>{profile.draft.officialContactUrl}</p>
              <ul>
                {profile.draft.recipients.map((item) => (
                  <li key={item.id}>
                    {item.id} · {item.label} · {item.email}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {profile.published && (
            <p>
              <a
                href={`/${isBusiness ? "businesses" : isCreator ? "creators" : "brands"}/${encodeURIComponent(channelSlug)}`}
              >
                View published profile
              </a>
            </p>
          )}
          {isIndependent && !identityReady && (
            <p>
              Identity review is still pending. You can save and prepare this profile while it is
              reviewed.
            </p>
          )}
          {isOwner && isIndependent && profile.channel && (
            <ChannelIdentityReviewPanel
              key={channelSlug + profile.channel.version}
              channelSlug={channelSlug}
              identity={profile.channel}
              onChanged={refresh}
            />
          )}
          <h3>Required approved artwork</h3>
          <ul>
            {requiredArtwork.map((spec) => (
              <li key={spec.slot}>
                {spec.title}:{" "}
                {profile.artwork.some((item) => item.slot === spec.slot && item.ready)
                  ? "Ready"
                  : "Upload and approval needed"}
              </li>
            ))}
          </ul>
          <p>Use the artwork controls below, then refresh this profile’s readiness.</p>
          {isOwner && (
            <fieldset disabled={Boolean(busy)}>
              <legend>Owner publication review</legend>
              <label>
                Official channel authorship disclosure
                <textarea
                  rows={3}
                  maxLength={2000}
                  value={disclosure}
                  onChange={(event) => {
                    setDisclosure(event.target.value);
                    setReviewed(false);
                  }}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  style={{
                    width: 18,
                    height: 18,
                    minHeight: 18,
                    display: "inline-block",
                    marginRight: 8,
                    padding: 0,
                  }}
                  checked={reviewed}
                  onChange={(event) => setReviewed(event.target.checked)}
                />{" "}
                I reviewed the saved profile, official authorship disclosure and approved artwork
                for publication.
              </label>
              {dirty && <p>Save your form changes before publishing.</p>}
              <button
                type="button"
                disabled={
                  stale ||
                  dirty ||
                  !reviewed ||
                  !artworkReady ||
                  !disclosure.trim() ||
                  (isIndependent && !identityReady) ||
                  profile.version < 1
                }
                onClick={() => void decide("publish")}
              >
                {busy === "publish" ? "Publishing…" : "Publish reviewed profile"}
              </button>
              {profile.published && (
                <>
                  <label>
                    <input
                      type="checkbox"
                      style={{
                        width: 18,
                        height: 18,
                        minHeight: 18,
                        display: "inline-block",
                        marginRight: 8,
                        padding: 0,
                      }}
                      checked={withdrawConfirmed}
                      onChange={(event) => setWithdrawConfirmed(event.target.checked)}
                    />{" "}
                    Withdraw this profile from public discovery and its channel page.
                  </label>
                  <button
                    type="button"
                    disabled={stale || !withdrawConfirmed}
                    onClick={() => void decide("withdraw")}
                  >
                    {busy === "withdraw" ? "Withdrawing…" : "Withdraw public profile"}
                  </button>
                </>
              )}
            </fieldset>
          )}
        </>
      )}
    </section>
  );
}
