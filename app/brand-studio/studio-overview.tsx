"use client";
import { type RefObject, useEffect, useRef, useState } from "react";
import { contentCheckLabel } from "../../lib/domain/content-check";
import "./studio-tools.css";
import { ChannelDashboardReport } from "./channel-dashboard-report";

type OverviewTotals = {
  total: number;
  publishedFlares: number;
  clearedMedia: number;
  otherItems: number;
};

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
  nextCursor?: string | null;
  hasMore?: boolean;
  totals?: OverviewTotals;
};
type ProfileDraft = { description: string } & Record<string, unknown>;
type Profile = { version: number; draft: ProfileDraft };
type LibraryStatus = "loading" | "ready" | "partial" | "unavailable";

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
function reviewRow(item: Overview["media"][number]) {
  const rights =
    item.rights === null ? "Not required" : item.rights ? "Confirmed" : "Not confirmed";
  const updated = Number.isNaN(Date.parse(item.updated))
    ? item.updated
    : updatedDate.format(new Date(item.updated));
  return [item.title, rights, reviewStateLabel(item.status), updated];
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

/** The overview tab: the channel picker, its library, its public identity and, for brands,
 * the submission review list. */
export function useStudioOverview({
  slug,
  channelType,
  canEdit,
  channels,
  changeChannel,
  openUpload,
  openFlare,
  openProfile,
  profileRevision,
  authoritySequence,
  artwork,
  review,
}: {
  slug: string;
  channelType: string;
  canEdit: boolean;
  channels: Array<{ slug: string; name: string }>;
  changeChannel: (slug: string) => void;
  openUpload: () => void;
  openFlare: () => void;
  openProfile: () => void;
  profileRevision: number;
  authoritySequence: RefObject<number>;
  /** Same-origin artwork for a library item, when it has one. */
  artwork: (mediaId: string) => string | null;
  /** Brands review their submissions here; other channels use the Submissions tab. */
  review: boolean;
}) {
  const [attempt, setAttempt] = useState(0);
  const overviewKey = `${slug}:${profileRevision}:${attempt}`;
  const [result, setResult] = useState<{
    key: string;
    slug: string;
    status: Exclude<LibraryStatus, "loading">;
    data: Overview | null;
    loadingMore: boolean;
    loadMoreError: boolean;
  } | null>(null);
  const overviewSequence = useRef(0);
  const activeResult = result && result.key === overviewKey && result.slug === slug ? result : null;
  const libraryStatus: LibraryStatus = !slug
    ? "unavailable"
    : !activeResult
      ? "loading"
      : activeResult.status;
  const data = activeResult?.data ?? null;
  const loadingMore = Boolean(activeResult?.loadingMore);
  const loadMoreError = Boolean(activeResult?.loadMoreError);
  const [loaded, setLoaded] = useState<{ endpoint: string; profile: Profile } | null>(null);
  const [description, setDescription] = useState("");
  const [query, setQuery] = useState("");
  const [save, setSave] = useState<"" | "saving" | "saved" | "failed" | "changed">("");
  const endpoint = profileEndpoint(slug, channelType);
  const profile = loaded && loaded.endpoint === endpoint ? loaded.profile : null;

  useEffect(() => {
    if (!slug) return;
    const abort = new AbortController();
    const generation = ++overviewSequence.current;
    void readJson<Overview>(`/api/brand-studio/channels/${encodeURIComponent(slug)}/overview`, {
      signal: abort.signal,
    })
      .then((value) => {
        if (abort.signal.aborted || generation !== overviewSequence.current) return;
        setResult({
          key: overviewKey,
          slug,
          status: value.hasMore ? "partial" : "ready",
          data: value,
          loadingMore: false,
          loadMoreError: false,
        });
      })
      .catch(() => {
        if (abort.signal.aborted || generation !== overviewSequence.current) return;
        setResult({
          key: overviewKey,
          slug,
          status: "unavailable",
          data: null,
          loadingMore: false,
          loadMoreError: false,
        });
      });
    if (endpoint)
      void readJson<{ profile: Profile }>(endpoint, { signal: abort.signal })
        .then(({ profile: value }) => {
          if (abort.signal.aborted || generation !== overviewSequence.current) return;
          setLoaded({ endpoint, profile: value });
          setSave("");
          setDescription(value.draft.description ?? "");
        })
        .catch(() => undefined);
    return () => {
      abort.abort();
      overviewSequence.current += 1;
    };
  }, [slug, endpoint, profileRevision, overviewKey]);

  const retryOverview = () => {
    setAttempt((current) => current + 1);
  };

  const loadMore = async () => {
    const cursor = data?.nextCursor;
    if (!slug || !cursor || loadingMore) return;
    const generation = overviewSequence.current;
    const key = overviewKey;
    setResult((current) =>
      current && current.key === key && current.slug === slug
        ? { ...current, loadingMore: true, loadMoreError: false }
        : current,
    );
    try {
      const next = await readJson<Overview>(
        `/api/brand-studio/channels/${encodeURIComponent(slug)}/overview?cursor=${encodeURIComponent(cursor)}`,
      );
      if (generation !== overviewSequence.current) return;
      setResult((current) => {
        if (!current || current.key !== key || current.slug !== slug || !current.data)
          return current;
        const existing = new Set(current.data.media.map((item) => item.id));
        const merged = [
          ...current.data.media,
          ...next.media.filter((item) => !existing.has(item.id)),
        ];
        return {
          ...current,
          status: next.hasMore ? "partial" : "ready",
          loadingMore: false,
          loadMoreError: false,
          data: {
            ...next,
            media: merged,
          },
        };
      });
    } catch {
      if (generation !== overviewSequence.current) return;
      setResult((current) =>
        current && current.key === key && current.slug === slug
          ? { ...current, status: "partial", loadingMore: false, loadMoreError: true }
          : current,
      );
    }
  };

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
  const loadedMedia = data?.media ?? [];
  const media = loadedMedia.filter((item) =>
    item.title.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const confirmedEmpty =
    libraryStatus === "ready" &&
    loadedMedia.length === 0 &&
    (data?.totals ? data.totals.total === 0 : true);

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
    <>
      <ChannelDashboardReport
        slug={slug}
        media={libraryStatus === "ready" || libraryStatus === "partial" ? loadedMedia : null}
        totals={data?.totals ?? null}
        libraryStatus={libraryStatus}
        canEdit={canEdit}
        openUpload={openUpload}
        openFlare={openFlare}
      />
      <section className="tv-panel stoPanel" aria-labelledby="studio-your-channel">
        <h2 id="studio-your-channel">Your channel</h2>
        <div className="studioChannelBar">
          <label className="tv-field">
            <span>Channel</span>
            <select
              className="tv-select"
              value={slug}
              onChange={(event) => changeChannel(event.currentTarget.value)}
            >
              {channels.map((item) => (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="tv-field">
            <span>Search workspace</span>
            <input
              className="tv-input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button type="button" className="tv-btn-lime" disabled={!canEdit} onClick={openUpload}>
            Upload media
          </button>
        </div>
      </section>
      <section className="tv-panel stoPanel" aria-labelledby="studio-library">
        <h2 id="studio-library">Channel library</h2>
        {libraryStatus === "loading" ? (
          <p className="tv-empty" role="status">
            Loading channel library…
          </p>
        ) : libraryStatus === "unavailable" ? (
          <div className="tv-empty" role="alert">
            <p>Channel library is temporarily unavailable.</p>
            <button type="button" onClick={retryOverview}>
              Retry
            </button>
          </div>
        ) : media.length ? (
          <>
            <ul className="studioLibrary">
              {media.map((item) => {
                const src = artwork(item.id);
                return (
                  <li key={item.id}>
                    {src ? (
                      <img src={src} alt="" loading="lazy" />
                    ) : (
                      <span className="studioLibraryMedia tv-neutral-box" />
                    )}
                    <strong>{item.title}</strong>
                    <span>{reviewStateLabel(item.status)}</span>
                  </li>
                );
              })}
            </ul>
            {libraryStatus === "partial" && data?.nextCursor ? (
              <div className="tv-actions">
                <span role="status">
                  Showing {loadedMedia.length}
                  {data.totals ? ` of ${data.totals.total}` : ""} items
                  {loadMoreError ? " · Could not load the next page." : ""}
                </span>
                <button type="button" disabled={loadingMore} onClick={() => void loadMore()}>
                  {loadingMore ? "Loading…" : loadMoreError ? "Retry" : "Load more"}
                </button>
              </div>
            ) : null}
          </>
        ) : confirmedEmpty && !query.trim() ? (
          <p className="tv-empty">No media uploaded yet.</p>
        ) : (
          <p className="tv-empty">Nothing in this channel matches your search.</p>
        )}
      </section>
      <section className="tv-panel stoPanel" aria-labelledby="studio-identity">
        <h2 id="studio-identity">{review ? "Public identity" : "Appearance"}</h2>
        <div className="tv-form">
          {/* The name and website come from the verified profile; they change through identity review. */}
          <label className="tv-field">
            <span>Channel name</span>
            <input className="tv-input" value={data?.name ?? ""} readOnly />
          </label>
          <label className="tv-field">
            <span>Description</span>
            <textarea
              className="tv-input"
              maxLength={600}
              rows={4}
              value={profile ? description : ""}
              readOnly={!endpoint || !canEdit || !profile || needsSetup}
              onChange={(event) => {
                setDescription(event.target.value);
                setSave((current) =>
                  current === "saving" || current === "changed" ? current : "",
                );
              }}
            />
          </label>
          <label className="tv-field">
            <span>{review ? "Official website" : "Website"}</span>
            <input className="tv-input" value={data?.website ?? ""} readOnly />
          </label>
          <div className="tv-actions">
            <button
              type="button"
              className="tv-btn-lime"
              // The button keeps its name while its text reports the save state.
              aria-label={setup ? "Set up profile" : "Save draft"}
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
        </div>
      </section>
      {review ? (
        <section className="tv-panel stoPanel" aria-labelledby="studio-review">
          <h2 id="studio-review">Submission review</h2>
          {libraryStatus === "loading" ? (
            <p className="tv-empty" role="status">
              Loading submission review…
            </p>
          ) : libraryStatus === "unavailable" ? (
            <div className="tv-empty" role="alert">
              <p>Submission review is temporarily unavailable.</p>
              <button type="button" onClick={retryOverview}>
                Retry
              </button>
            </div>
          ) : media.length ? (
            <>
              <div
                className="stoTableScroll"
                role="region"
                aria-labelledby="studio-review"
                tabIndex={0}
              >
                <table className="stoTable">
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
                        {reviewRow(item).map((cell, index) => (
                          <td key={index}>{cell}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {libraryStatus === "partial" && data?.nextCursor ? (
                <div className="tv-actions">
                  <span role="status">
                    Showing {loadedMedia.length}
                    {data.totals ? ` of ${data.totals.total}` : ""} items
                    {loadMoreError ? " · Could not load the next page." : ""}
                  </span>
                  <button type="button" disabled={loadingMore} onClick={() => void loadMore()}>
                    {loadingMore ? "Loading…" : loadMoreError ? "Retry" : "Load more"}
                  </button>
                </div>
              ) : null}
            </>
          ) : confirmedEmpty && !query.trim() ? (
            <p className="tv-empty">Nothing is waiting for review.</p>
          ) : (
            <p className="tv-empty">Nothing in this channel matches your search.</p>
          )}
        </section>
      ) : null}
    </>
  );
}
