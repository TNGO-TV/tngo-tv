"use client";
import { type ReactNode, type RefObject, useEffect, useState } from "react";
import "./studio-overview.css";
import { contentCheckLabel } from "../../lib/domain/content-check";

type Overview = {
  name: string;
  description: string;
  path: string | null;
  website: string | null;
  media: {
    id: string;
    title: string;
    status: string;
    /** 1 when the uploader confirmed the rights; null for Flares (no rights declaration). */
    rights: number | null;
    updated: string;
  }[];
};
type ProfileDraft = { description: string } & Record<string, unknown>;
type Profile = { version: number; draft: ProfileDraft };

/** Library and review rows: published, or the content check's state (cleared, removed as
 * illegal, awaiting check). */
export const reviewStateLabel = (status: string) =>
  status === "live" ? "Published" : contentCheckLabel(status);

const updatedDate = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

function formatUpdated(value: string) {
  return Number.isNaN(Date.parse(value)) ? value : updatedDate.format(new Date(value));
}

function rightsLabel(rights: number | null) {
  return rights === null ? "Not required" : rights ? "Confirmed" : "Not confirmed";
}

/** The profile draft endpoint for each kind of channel; other channels have no public profile,
 * so their "Save draft" is switched off. */
function profileEndpoint(slug: string, channelType: string) {
  const kind = {
    manufacturer: "public-profile",
    creator: "creator-profile",
    business: "business-profile",
  }[channelType];
  return kind ? `/api/brand-studio/channels/${encodeURIComponent(slug)}/${kind}` : null;
}

async function readJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as T;
}

/** The overview view: channel switcher, KPI strip, searchable library, public identity editor, and review table. */
export function useStudioOverview({
  slug,
  channelType,
  canEdit,
  channels,
  changeChannel,
  openUpload,
  openProfile,
  profileRevision,
  authoritySequence,
  artwork,
}: {
  slug: string;
  channelType: string;
  canEdit: boolean;
  channels: Array<{ slug: string; name: string }>;
  changeChannel: (slug: string) => void;
  openUpload: () => void;
  openProfile: () => void;
  profileRevision: number;
  authoritySequence: RefObject<number>;
  /** Same-origin artwork for a library item, when it has one. */
  artwork: (mediaId: string) => string | null;
}): ReactNode {
  const [data, setData] = useState<Overview | null>(null);
  const [loaded, setLoaded] = useState<{ endpoint: string; profile: Profile } | null>(null);
  const [description, setDescription] = useState("");
  const [query, setQuery] = useState("");
  const [save, setSave] = useState<"" | "saving" | "saved" | "failed" | "changed">("");
  const endpoint = profileEndpoint(slug, channelType);
  const profile = loaded && loaded.endpoint === endpoint ? loaded.profile : null;

  useEffect(() => {
    if (!slug) return;
    const abort = new AbortController();
    void readJson<Overview>(`/api/brand-studio/channels/${encodeURIComponent(slug)}/overview`, {
      signal: abort.signal,
    })
      .then((value) => !abort.signal.aborted && setData(value))
      .catch(() => undefined);
    if (endpoint)
      void readJson<{ profile: Profile }>(endpoint, { signal: abort.signal })
        .then(({ profile: value }) => {
          if (abort.signal.aborted) return;
          setLoaded({ endpoint, profile: value });
          setSave("");
          setDescription(value.draft.description ?? "");
        })
        .catch(() => undefined);
    return () => abort.abort();
  }, [slug, endpoint, profileRevision]);

  const needsSetup = channelType === "manufacturer" && profile?.version === 0;
  const saveDraft = async () => {
    if (!canEdit || !endpoint || !profile || needsSetup) return;
    const authority = authoritySequence.current;
    setSave("saving");
    try {
      const { profile: value } = await readJson<{ profile: Profile }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ ...profile.draft, description, expectedVersion: profile.version }),
      });
      if (authority !== authoritySequence.current) return;
      setLoaded({ endpoint, profile: value });
      setDescription((current) =>
        current === description ? (value.draft.description ?? "") : current,
      );
      setSave("saved");
    } catch (reason) {
      if (authority !== authoritySequence.current) return;
      setSave(reason instanceof Error && reason.message === "409" ? "changed" : "failed");
    }
  };

  const dirty = Boolean(profile && description !== (profile.draft.description ?? ""));
  const allMedia = data?.media ?? [];
  const media = allMedia.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const publishedCount = allMedia.filter((item) => item.status === "live").length;
  const pendingCount = allMedia.filter((item) => item.status !== "live").length;
  const setup = canEdit && needsSetup;
  const saveLabel =
    save === "saving"
      ? "Saving…"
      : save === "saved" && !dirty
        ? "Draft saved"
        : save === "failed"
          ? "Try again"
          : save === "changed"
            ? "Reload to save"
            : "Save draft";

  return (
    <div className="soWrap">
      {/* Workspace Selector & Primary Actions */}
      <section className="soControls" aria-label="Your channel">
        <div className="soFieldGroup">
          <label htmlFor="studio-channel-select" className="soFieldLabel">
            Channel
          </label>
          <select
            id="studio-channel-select"
            className="studioField"
            aria-label="Channel"
            value={slug}
            onChange={(event) => changeChannel(event.currentTarget.value)}
          >
            {channels.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </div>

        <div className="soFieldGroup">
          <label htmlFor="studio-workspace-search" className="soFieldLabel">
            Search workspace
          </label>
          <input
            id="studio-workspace-search"
            className="studioField"
            aria-label="Search workspace"
            type="search"
            placeholder="Filter titles in this channel"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>

        <div className="soActions">
          <button type="button" className="soPrimaryBtn" onClick={openUpload} disabled={!canEdit}>
            Upload media
          </button>
          <button type="button" className="soSecondaryBtn" onClick={openProfile}>
            Appearance
          </button>
        </div>
      </section>

      {/* Channel Totals */}
      <section className="soKpiGrid" aria-label="Channel summary">
        <article className="soKpiCard">
          <p className="soKpiLabel">Library Media</p>
          <p className="soKpiValue">{allMedia.length}</p>
        </article>
        <article className="soKpiCard">
          <p className="soKpiLabel">Published</p>
          <p className="soKpiValue">{publishedCount}</p>
        </article>
        <article className="soKpiCard">
          <p className="soKpiLabel">In Check / Draft</p>
          <p className="soKpiValue">{pendingCount}</p>
        </article>
      </section>

      {/* Channel Library */}
      <section className="soSection" aria-label="Channel library">
        <div className="soSectionHead">
          <div>
            <p className="soSectionKicker">MEDIA CATALOG</p>
            <h2 className="soSectionTitle">Channel library</h2>
          </div>
          <button type="button" className="soSecondaryBtn" onClick={openUpload} disabled={!canEdit}>
            Open Content Studio
          </button>
        </div>

        {media.length > 0 ? (
          <div className="soGrid">
            {media.map((item) => {
              const src = artwork(item.id);
              return (
                <article key={item.id} className="soCard">
                  {src ? (
                    <div className="soMedia">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={item.title} loading="lazy" className="soMediaImg" />
                    </div>
                  ) : (
                    <div className="soMediaNeutral" aria-hidden="true" />
                  )}
                  <div className="soCardBody">
                    <h3 className="soCardTitle">{item.title}</h3>
                    <p className="soCardMeta">{reviewStateLabel(item.status)}</p>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="soGrid">
            {[0, 1, 2].map((index) => (
              <div key={index} className="soCard">
                <div className="soMediaNeutral" aria-hidden="true" />
                <div className="soCardBody">
                  <p className="soEmptyNote">Uploaded films, stories, and flares appear here.</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Public Identity Quick Editor */}
      <section className="soSection" aria-label="Public identity">
        <div className="soSectionHead">
          <div>
            <p className="soSectionKicker">CHANNEL PROFILE</p>
            <h2 className="soSectionTitle">Public identity</h2>
          </div>
          <button
            type="button"
            className="soPrimaryBtn"
            onClick={setup ? openProfile : () => void saveDraft()}
            disabled={
              !setup &&
              (!endpoint ||
                !canEdit ||
                !profile ||
                save === "saving" ||
                save === "changed" ||
                !dirty)
            }
          >
            {setup ? "Set up profile" : saveLabel}
          </button>
        </div>

        <div className="soIdentityGrid">
          <div className="soFieldGroup">
            <label htmlFor="studio-identity-name" className="soFieldLabel">
              Channel name
            </label>
            <input
              id="studio-identity-name"
              className="studioField"
              aria-label="Channel name"
              value={data?.name ?? ""}
              readOnly
            />
          </div>
          <div className="soFieldGroup">
            <label htmlFor="studio-identity-website" className="soFieldLabel">
              Website
            </label>
            <input
              id="studio-identity-website"
              className="studioField"
              aria-label="Website"
              value={data?.website ?? ""}
              readOnly
            />
          </div>
          <div className="soFieldGroup soIdentityFull">
            <label htmlFor="studio-identity-description" className="soFieldLabel">
              Description
            </label>
            <textarea
              id="studio-identity-description"
              className="studioField soTextarea"
              aria-label="Description"
              maxLength={600}
              value={profile ? description : ""}
              readOnly={!endpoint || !canEdit || !profile || needsSetup}
              onChange={(event) => {
                setDescription(event.target.value);
                setSave((current) =>
                  current === "saving" || current === "changed" ? current : "",
                );
              }}
            />
          </div>
        </div>
      </section>

      {/* Submission Review Table */}
      <section className="soSection" aria-label="Submission review">
        <div className="soSectionHead">
          <div>
            <p className="soSectionKicker">RIGHTS &amp; CONTENT CHECK</p>
            <h2 className="soSectionTitle">Submission review</h2>
          </div>
        </div>

        {media.length > 0 ? (
          <div className="soTableWrap">
            <table className="soTable">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Rights</th>
                  <th>State</th>
                  <th>Updated</th>
                </tr>
              </thead>
              <tbody>
                {media.map((item) => (
                  <tr key={item.id}>
                    <td>{item.title}</td>
                    <td>{rightsLabel(item.rights)}</td>
                    <td>{reviewStateLabel(item.status)}</td>
                    <td>{formatUpdated(item.updated)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="soEmptyNote">
            Rights declarations and automated content-check statuses appear here after upload.
          </p>
        )}
      </section>
    </div>
  );
}
