"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PublicFilmRelease } from "./public-film-release";
import { UploadReviews } from "./upload-reviews";
import { CreatorUploadReviews } from "./creator-upload-reviews";
import "./media-review.css";

type ArtworkOption = {
  path: string;
  label: string;
  orientation: "landscape" | "portrait" | "square";
};

type ReviewChannel = {
  id: string;
  slug: string;
  name: string;
  disclosure: string;
  logo: { path: string; alt: string; surface: "light" | "dark" };
  sectionOptions: string[];
  artworkOptions: ArtworkOption[];
};

type ReviewItem = {
  id: string;
  channel: { id: string; slug: string; name: string };
  source: { filename: string };
  media: { collection: string; orientation: string; durationMs: number | null };
  release: {
    inclusionStatus: string;
    releaseStatus: string;
    version: number;
    publicApprovedAt: string | null;
    automaticPublish: false;
    automaticSyndication: false;
  };
  editorial: {
    curatedTitle: string;
    curatedSynopsis: string;
    channelSection: string;
    displayOrder: number;
    cardArtworkPath: string;
    artworkDisclosure: string;
    status: "unedited" | "draft" | "approved";
    version: number;
    approvedVersion: number;
    updatedAt: string | null;
    updatedBy: string | null;
    approvedAt: string | null;
  };
  playback: { status: string | null; sourceKind: string | null; version: number };
  archive: {
    assetId: string | null;
    provider: string | null;
    status: string | null;
    verificationStatus: string | null;
    verifiedAt: string | null;
  };
  stream: {
    assetStatus: string | null;
    jobStatus: string | null;
    accessPolicy: string | null;
    errorCode: string | null;
  };
  rights: {
    uploadId: string | null;
    owner: string | null;
    confirmed: boolean;
    musicStatus: string | null;
    publicReleaseConfirmed: boolean;
    declarationVersion: number;
  };
  processingJobId: string | null;
};

type ReviewPayload = {
  channels: ReviewChannel[];
  counts: {
    videos: number;
    approved: number;
    drafts: number;
    unedited: number;
    playable: number;
    awaitingArchive: number;
  };
  items: ReviewItem[];
};

type EditorDraft = {
  curatedTitle: string;
  curatedSynopsis: string;
  channelSection: string;
  displayOrder: string;
  cardArtworkPath: string;
};

type BatchProgress = {
  total: number;
  completed: number;
  accepted: number;
  failed: number;
  current: string;
  failures: string[];
};

const emptyDraft: EditorDraft = {
  curatedTitle: "",
  curatedSynopsis: "",
  channelSection: "",
  displayOrder: "0",
  cardArtworkPath: "",
};

const filters = [
  ["all", "All films"],
  ["unedited", "Unedited"],
  ["draft", "Draft"],
  ["approved", "Approved"],
  ["playable", "Playable"],
  ["awaiting_archive", "Awaiting archive"],
  ["attention", "Needs attention"],
] as const;

async function responseMessage(response: Response) {
  try {
    const payload = (await response.json()) as { message?: string };
    return payload.message || "The private Mux action could not be completed.";
  } catch {
    return "The private Mux action could not be completed.";
  }
}

async function runWithConcurrency<T>(
  items: T[],
  maximum: number,
  worker: (item: T) => Promise<void>,
) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(maximum, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

export default function MediaReviewPage() {
  const [payload, setPayload] = useState<ReviewPayload | null>(null);
  const selectedIdRef = useRef("");
  const [loading, setLoading] = useState(true);
  const [reloading, setReloading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [brand, setBrand] = useState("all");
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("all");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<EditorDraft>(emptyDraft);
  const [busyAction, setBusyAction] = useState<"" | "draft" | "approved" | "release">("");
  const [conflict, setConflict] = useState(false);
  const [batchScope, setBatchScope] = useState<"visible" | "all">("all");
  const [batchMusicStatus, setBatchMusicStatus] = useState("");
  const [batchMusicSelectionKey, setBatchMusicSelectionKey] = useState("");
  const [batchAuthorityConfirmed, setBatchAuthorityConfirmed] = useState(false);
  const [batchAuthorityKey, setBatchAuthorityKey] = useState("");
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgress | null>(null);

  const applySelection = useCallback((item: ReviewItem | undefined) => {
    if (!item) {
      selectedIdRef.current = "";
      setSelectedId("");
      setDraft(emptyDraft);
      return;
    }
    selectedIdRef.current = item.id;
    setSelectedId(item.id);
    setDraft(draftFromItem(item));
  }, []);

  const load = useCallback(async () => {
    setError("");
    const response = await fetch("/api/studio/media-review", { cache: "no-store" });
    const next = (await response.json()) as ReviewPayload & { message?: string };
    if (!response.ok) throw new Error(next.message ?? "The media review desk could not be loaded.");
    setPayload(next);
    setConflict(false);
    const item =
      next.items.find((candidate) => candidate.id === selectedIdRef.current) ?? next.items[0];
    selectedIdRef.current = item?.id ?? "";
    setSelectedId(item?.id ?? "");
    setDraft(item ? draftFromItem(item) : emptyDraft);
  }, []);

  const refreshStreamStatuses = useCallback(async () => {
    const response = await fetch("/api/studio/media-review", { cache: "no-store" });
    const next = (await response.json()) as ReviewPayload & { message?: string };
    if (!response.ok) throw new Error(next.message ?? "Mux status could not be refreshed.");
    setPayload(next);
  }, []);

  const reload = async () => {
    if (reloading) return;
    setReloading(true);
    try {
      await load();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The media review desk could not be loaded.",
      );
    } finally {
      setReloading(false);
    }
  };

  useEffect(() => {
    // Loading completes asynchronously after the owner-only API responds.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load()
      .catch((reason: unknown) =>
        setError(
          reason instanceof Error ? reason.message : "The media review desk could not be loaded.",
        ),
      )
      .finally(() => setLoading(false));
  }, [load]);

  const selectedItem = useMemo(
    () => payload?.items.find((item) => item.id === selectedId) ?? null,
    [payload, selectedId],
  );
  const selectedChannel = useMemo(
    () => payload?.channels.find((channel) => channel.id === selectedItem?.channel.id) ?? null,
    [payload, selectedItem],
  );
  const visibleItems = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (payload?.items ?? []).filter((item) => {
      if (brand !== "all" && item.channel.slug !== brand) return false;
      if (
        needle &&
        ![
          item.editorial.curatedTitle,
          item.source.filename,
          item.channel.name,
          item.editorial.channelSection,
        ].some((value) => value.toLowerCase().includes(needle))
      )
        return false;
      if (filter === "unedited" || filter === "draft" || filter === "approved") {
        return item.editorial.status === filter;
      }
      if (filter === "playable") return isPlayable(item);
      if (filter === "awaiting_archive") return isAwaitingArchive(item);
      if (filter === "attention") return needsAttention(item);
      return true;
    });
  }, [brand, filter, payload, query]);
  const allBatchCandidates = useMemo(
    () => (payload?.items ?? []).filter(isPrivateStreamCandidate),
    [payload],
  );
  const visibleBatchCandidates = useMemo(
    () => visibleItems.filter(isPrivateStreamCandidate),
    [visibleItems],
  );
  const batchCandidates = batchScope === "all" ? allBatchCandidates : visibleBatchCandidates;
  const batchCandidateKey = [
    batchScope,
    brand,
    filter,
    query.trim().toLowerCase(),
    ...batchCandidates.map((item) =>
      [
        item.id,
        item.rights.uploadId,
        item.rights.declarationVersion,
        item.rights.confirmed ? 1 : 0,
        item.rights.musicStatus,
        item.rights.publicReleaseConfirmed ? 1 : 0,
      ].join(":"),
    ),
  ].join("|");
  const currentBatchMusicStatus =
    batchMusicSelectionKey === batchCandidateKey ? batchMusicStatus : "";
  const currentBatchAuthorityConfirmed =
    batchAuthorityConfirmed && batchAuthorityKey === batchCandidateKey;
  const batchNeedsMusicChoice = batchCandidates.some(
    (item) => !new Set(["none", "owned", "licensed"]).has(item.rights.musicStatus ?? ""),
  );
  const activeStreamCount = (payload?.items ?? []).filter((item) =>
    new Set(["submitting", "processing"]).has(item.stream.jobStatus ?? ""),
  ).length;

  useEffect(() => {
    if (batchBusy || activeStreamCount < 1) return;
    const statusTimer = window.setInterval(() => {
      void refreshStreamStatuses().catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Mux status could not be refreshed."),
      );
    }, 15_000);
    return () => window.clearInterval(statusTimer);
  }, [activeStreamCount, batchBusy, refreshStreamStatuses]);

  const order = Number(draft.displayOrder);
  const valid = Boolean(
    selectedItem &&
    selectedChannel &&
    draft.curatedTitle.trim().length >= 1 &&
    draft.curatedTitle.trim().length <= 160 &&
    draft.curatedSynopsis.length <= 4_000 &&
    selectedChannel.sectionOptions.includes(draft.channelSection) &&
    draft.displayOrder.trim() !== "" &&
    Number.isSafeInteger(order) &&
    order >= 0 &&
    order <= 9_999 &&
    selectedChannel.artworkOptions.some((option) => option.path === draft.cardArtworkPath),
  );
  const dirty = Boolean(
    selectedItem &&
    (draft.curatedTitle !== selectedItem.editorial.curatedTitle ||
      draft.curatedSynopsis !== selectedItem.editorial.curatedSynopsis ||
      draft.channelSection !== selectedItem.editorial.channelSection ||
      draft.displayOrder !== String(selectedItem.editorial.displayOrder) ||
      draft.cardArtworkPath !== selectedItem.editorial.cardArtworkPath),
  );

  const selectReviewItem = (item: ReviewItem) => {
    if (busyAction) return;
    if (
      dirty &&
      selectedItem?.id !== item.id &&
      !window.confirm("Discard the unsaved presentation changes for this film?")
    )
      return;
    applySelection(item);
    setError("");
    setNotice("");
    setConflict(false);
  };

  const save = async (status: "draft" | "approved") => {
    if (!selectedItem || !valid) return;
    const statusChanged = selectedItem.editorial.status !== status;
    if (!dirty && !statusChanged) return;
    setBusyAction(status);
    setError("");
    setNotice("");
    setConflict(false);
    try {
      const response = await fetch(
        `/api/studio/media-review/${encodeURIComponent(selectedItem.id)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            expectedVersion: selectedItem.editorial.version,
            curatedTitle: draft.curatedTitle,
            curatedSynopsis: draft.curatedSynopsis,
            channelSection: draft.channelSection,
            displayOrder: order,
            cardArtworkPath: draft.cardArtworkPath,
            status,
          }),
        },
      );
      const result = (await response.json()) as {
        item?: ReviewItem;
        message?: string;
        error?: string;
      };
      if (!response.ok || !result.item) {
        if (response.status === 409 && result.error === "EDITORIAL_VERSION_CONFLICT") {
          setConflict(true);
          throw new Error(
            "This film changed in another session. Refresh the review desk before saving.",
          );
        }
        throw new Error(result.message ?? "The editorial presentation could not be saved.");
      }
      const saved = result.item;
      setPayload((current) => (current ? replaceItemAndCounts(current, saved) : current));
      if (selectedIdRef.current === saved.id) setDraft(draftFromItem(saved));
      setNotice(
        status === "approved"
          ? saved.release.releaseStatus === "public_preview"
            ? "Curation approved. This already-public film now uses the approved TNGO presentation; no syndication was triggered."
            : "Curation approved for a later, separate release decision. The film remains private and unsyndicated."
          : "Draft curation saved. Viewers, release state and syndication were not changed.",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "The editorial presentation could not be saved.",
      );
    } finally {
      setBusyAction("");
    }
  };

  const preparePrivateStream = async () => {
    if (
      busyAction ||
      batchBusy ||
      !currentBatchAuthorityConfirmed ||
      (batchNeedsMusicChoice &&
        !new Set(["none", "owned", "licensed"]).has(currentBatchMusicStatus)) ||
      !batchCandidates.length
    )
      return;
    const targets = [...batchCandidates];
    setBatchBusy(true);
    setError("");
    setNotice("");
    setBatchProgress({
      total: targets.length,
      completed: 0,
      accepted: 0,
      failed: 0,
      current: "Opening the private Mux queue…",
      failures: [],
    });
    try {
      await runWithConcurrency(targets, 3, async (item) => {
        setBatchProgress((current) =>
          current ? { ...current, current: item.editorial.curatedTitle } : current,
        );
        try {
          const currentMusicStatus = new Set(["none", "owned", "licensed"]).has(
            item.rights.musicStatus ?? "",
          )
            ? item.rights.musicStatus!
            : currentBatchMusicStatus;
          if (!item.rights.confirmed || item.rights.musicStatus !== currentMusicStatus) {
            const rightsResponse = await fetch(
              `/api/studio/media-uploads/${encodeURIComponent(item.rights.uploadId!)}/rights`,
              {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                  expectedVersion: item.rights.declarationVersion,
                  rightsOwner: item.rights.owner || item.channel.name,
                  rightsConfirmed: true,
                  musicRightsStatus: currentMusicStatus,
                  publicReleaseConfirmed: item.rights.publicReleaseConfirmed,
                }),
              },
            );
            if (!rightsResponse.ok) throw new Error(await responseMessage(rightsResponse));
          }

          const reconcile = item.stream.jobStatus === "processing";
          const streamResponse = await fetch(
            `/api/studio/media-processing/${encodeURIComponent(item.processingJobId!)}/${reconcile ? "reconcile" : "submit"}`,
            { method: "POST" },
          );
          if (!streamResponse.ok) throw new Error(await responseMessage(streamResponse));
          setBatchProgress((current) =>
            current
              ? {
                  ...current,
                  completed: current.completed + 1,
                  accepted: current.accepted + 1,
                }
              : current,
          );
        } catch (reason) {
          const message =
            reason instanceof Error ? reason.message : "Private Mux preparation failed.";
          setBatchProgress((current) =>
            current
              ? {
                  ...current,
                  completed: current.completed + 1,
                  failed: current.failed + 1,
                  failures: [
                    ...current.failures,
                    `${item.editorial.curatedTitle}: ${message}`,
                  ].slice(-8),
                }
              : current,
          );
        }
      });
      await refreshStreamStatuses();
      setNotice(
        "Private Stream preparation finished. Public release and syndication remain disabled; failed films can be retried with the same button.",
      );
    } finally {
      setBatchBusy(false);
      setBatchProgress((current) =>
        current ? { ...current, current: "Queue complete" } : current,
      );
    }
  };

  return (
    <main className="studioShell mediaReviewShell">
      <div className="studioMain mediaReviewMain">
        <header className="studioHeader mediaReviewHeader">
          <div>
            <p>TNGO OPERATIONS ROOM · OWNER REVIEW</p>
            <h1>Official Media Review</h1>
            <span>CURATION ONLY · RELEASE SEPARATE</span>
          </div>
          <div className="studioHeaderActions">
            <Link href="/studio/intake">Media intake</Link>
            <Link href="/brands">View brand suites</Link>
          </div>
        </header>

        <UploadReviews />
        <UploadReviews endpoint="/api/studio/flare-upload-reviews" label="Uploaded Flares" />
        <CreatorUploadReviews />
        <p className="mediaReviewAssurance">
          Shape how each official film is presented. Drafts never affect viewers. Approval never
          releases a private film, sends media to another platform or enables syndication.
        </p>
        {payload && (
          <section className="mediaReviewBatch" aria-labelledby="private-stream-heading">
            <div className="mediaReviewBatchIntro">
              <p>PRIVATE CLOUDFLARE PREPARATION</p>
              <h2 id="private-stream-heading">
                Prepare the verified film library in one controlled queue.
              </h2>
              <span>
                Up to three films move at once. Originals remain in TNGO custody, and existing
                release decisions are not changed or syndicated.
              </span>
            </div>
            <div className="mediaReviewBatchControls">
              <label>
                Queue
                <select
                  value={batchScope}
                  disabled={batchBusy}
                  onChange={(event) => setBatchScope(event.target.value as "visible" | "all")}
                >
                  <option value="all">
                    All eligible founding-brand films ({allBatchCandidates.length})
                  </option>
                  <option value="visible">
                    Current filtered view ({visibleBatchCandidates.length})
                  </option>
                </select>
              </label>
              <label>
                Music and audio rights
                <select
                  value={currentBatchMusicStatus}
                  disabled={batchBusy || !batchNeedsMusicChoice}
                  onChange={(event) => {
                    setBatchMusicStatus(event.target.value);
                    setBatchMusicSelectionKey(batchCandidateKey);
                  }}
                >
                  <option value="">
                    {batchNeedsMusicChoice
                      ? "Choose once for unconfirmed films"
                      : "Selected films already cleared"}
                  </option>
                  <option value="none">No third-party music</option>
                  <option value="owned">Owned by the rights holder</option>
                  <option value="licensed">Licensed for TNGO streaming</option>
                </select>
              </label>
              <label className="mediaReviewBatchCheck">
                <input
                  type="checkbox"
                  checked={currentBatchAuthorityConfirmed}
                  disabled={batchBusy}
                  onChange={(event) => {
                    setBatchAuthorityConfirmed(event.target.checked);
                    setBatchAuthorityKey(event.target.checked ? batchCandidateKey : "");
                  }}
                />
                <span>
                  I confirm TNGO may host and privately transcode these exact brand-supplied
                  masters. No release decision is changed.
                </span>
              </label>
              <button
                type="button"
                disabled={
                  Boolean(busyAction) ||
                  batchBusy ||
                  !currentBatchAuthorityConfirmed ||
                  (batchNeedsMusicChoice && !currentBatchMusicStatus) ||
                  !batchCandidates.length
                }
                onClick={() => void preparePrivateStream()}
              >
                {batchBusy
                  ? `Preparing ${batchProgress?.completed ?? 0} / ${batchProgress?.total ?? 0}…`
                  : batchCandidates.length
                    ? `Prepare ${batchCandidates.length} private film${batchCandidates.length === 1 ? "" : "s"}`
                    : "Private Mux queue is clear"}
              </button>
              <button
                className="mediaReviewBatchRefresh"
                type="button"
                disabled={Boolean(busyAction) || batchBusy || reloading}
                onClick={() => void reload()}
              >
                {reloading
                  ? "Refreshing…"
                  : activeStreamCount
                    ? `Refresh ${activeStreamCount} processing film${activeStreamCount === 1 ? "" : "s"}`
                    : "Refresh Mux status"}
              </button>
            </div>
            {batchProgress && (
              <div className="mediaReviewBatchProgress" aria-live="polite">
                <progress value={batchProgress.completed} max={batchProgress.total || 1} />
                <div>
                  <b>
                    {batchProgress.accepted} accepted · {batchProgress.failed} need attention
                  </b>
                  <span>{batchProgress.current}</span>
                </div>
                {batchProgress.failures.length > 0 && (
                  <details>
                    <summary>Show recent issues</summary>
                    {batchProgress.failures.map((failure) => (
                      <p key={failure}>{failure}</p>
                    ))}
                  </details>
                )}
              </div>
            )}
          </section>
        )}
        {error && (
          <div className="studioAlert error" role="alert">
            {error}
            {conflict && (
              <button type="button" disabled={reloading} onClick={() => void reload()}>
                {reloading ? "Reloading…" : "Reload review desk"}
              </button>
            )}
          </div>
        )}
        {notice && (
          <div className="studioAlert success" aria-live="polite">
            {notice}
          </div>
        )}
        {payload && (
          <PublicFilmRelease
            items={visibleItems}
            disabled={batchBusy || Boolean(busyAction) || reloading || dirty}
            onBusy={(busy) => setBusyAction(busy ? "release" : "")}
            onComplete={refreshStreamStatuses}
          />
        )}

        {loading ? (
          <div className="mediaReviewState" role="status">
            <b>Opening the owner review desk…</b>
            <span>Reading canonical films, archive state and TNGO presentation versions.</span>
          </div>
        ) : !payload ? (
          <div className="mediaReviewState">
            <b>The review desk is unavailable.</b>
            <button type="button" disabled={reloading} onClick={() => void reload()}>
              {reloading ? "Retrying…" : "Retry"}
            </button>
          </div>
        ) : !payload.items.length ? (
          <div className="mediaReviewState">
            <b>No canonical founding-brand films are ready for curation.</b>
            <Link href="/studio/intake">Open media intake</Link>
          </div>
        ) : (
          <>
            <section className="mediaReviewMetrics" aria-label="Review desk counts">
              {[
                ["Films", payload.counts.videos],
                ["Unedited", payload.counts.unedited],
                ["Draft curation", payload.counts.drafts],
                ["Approved", payload.counts.approved],
                ["Playable", payload.counts.playable],
                ["Awaiting archive", payload.counts.awaitingArchive],
              ].map(([label, value]) => (
                <article key={String(label)}>
                  <span>{label}</span>
                  <strong>{value}</strong>
                </article>
              ))}
            </section>

            <section className="mediaReviewTools" aria-label="Film filters">
              <div className="mediaReviewBrandTabs">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  className={brand === "all" ? "active" : ""}
                  aria-pressed={brand === "all"}
                  onClick={() => setBrand("all")}
                >
                  All brands
                </button>
                {payload.channels.map((channel) => (
                  <button
                    type="button"
                    key={channel.id}
                    className={`${brand === channel.slug ? "active" : ""} ${channel.logo.surface}`}
                    disabled={Boolean(busyAction)}
                    aria-pressed={brand === channel.slug}
                    onClick={() => setBrand(channel.slug)}
                    aria-label={`Filter ${channel.name} films`}
                  >
                    {channel.logo.path && <img src={channel.logo.path} alt={channel.logo.alt} />}
                  </button>
                ))}
              </div>
              <div className="mediaReviewSearchFilters">
                <label>
                  <span>Search films</span>
                  <input
                    type="search"
                    disabled={Boolean(busyAction)}
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Title, source or section"
                  />
                </label>
                <label>
                  <span>Review state</span>
                  <select
                    disabled={Boolean(busyAction)}
                    value={filter}
                    onChange={(event) => setFilter(event.target.value as typeof filter)}
                  >
                    {filters.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            <section className="mediaReviewWorkspace">
              <div className="mediaReviewFilmColumn">
                <div className="mediaReviewColumnHead">
                  <b>{visibleItems.length} films</b>
                  <span>Choose one film to curate</span>
                </div>
                {visibleItems.length ? (
                  <div className="mediaReviewFilmGrid">
                    {visibleItems.map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        className={`mediaReviewFilmCard ${selectedId === item.id ? "selected" : ""}`}
                        disabled={Boolean(busyAction)}
                        aria-pressed={selectedId === item.id}
                        onClick={() => selectReviewItem(item)}
                      >
                        <span className="mediaReviewFilmArt">
                          {item.editorial.cardArtworkPath && (
                            <img src={item.editorial.cardArtworkPath} alt="" />
                          )}
                          <i className="mediaReviewPlayCue" aria-hidden="true">
                            ▶
                          </i>
                        </span>
                        <span className="mediaReviewFilmCopy">
                          <small>
                            {item.channel.name} · {item.editorial.channelSection}
                          </small>
                          <b>{item.editorial.curatedTitle}</b>
                          <span className="mediaReviewStatusLines">
                            <i className={item.editorial.status}>
                              {displayStatus(item.editorial.status)}
                            </i>
                            <i className={isAwaitingArchive(item) ? "waiting" : "ready"}>
                              {isAwaitingArchive(item) ? "Archive pending" : "Archive verified"}
                            </i>
                            <i className={isPlayable(item) ? "ready" : "waiting"}>
                              {playbackLabel(item)}
                            </i>
                            <i className={isPublic(item) ? "public" : "private"}>
                              {isPublic(item) ? "Public preview" : "Private draft"}
                            </i>
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mediaReviewState compact">
                    <b>No films match these filters.</b>
                    <span>Your selected editor remains open until you choose another film.</span>
                  </div>
                )}
              </div>

              <aside className="mediaReviewEditor" aria-label="Selected film editor">
                {selectedItem && selectedChannel ? (
                  <>
                    <div className={`mediaReviewEditorBrand ${selectedChannel.logo.surface}`}>
                      {selectedChannel.logo.path && (
                        <img src={selectedChannel.logo.path} alt={selectedChannel.logo.alt} />
                      )}
                      <div>
                        <b>TNGO VERIFIED BRAND</b>
                        <span>{selectedChannel.disclosure}</span>
                      </div>
                    </div>
                    <div className="mediaReviewEditorPoster">
                      {draft.cardArtworkPath && (
                        <img src={draft.cardArtworkPath} alt="Selected authentic brand artwork" />
                      )}
                      <i className="mediaReviewPlayCue" aria-hidden="true">
                        ▶
                      </i>
                    </div>
                    <div className="mediaReviewEditorSource">
                      <span>Canonical source</span>
                      <b>{selectedItem.source.filename}</b>
                    </div>

                    <label>
                      Public title
                      <input
                        disabled={Boolean(busyAction)}
                        value={draft.curatedTitle}
                        maxLength={160}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, curatedTitle: event.target.value }))
                        }
                      />
                    </label>
                    <label>
                      Synopsis
                      <textarea
                        disabled={Boolean(busyAction)}
                        value={draft.curatedSynopsis}
                        maxLength={4000}
                        rows={5}
                        onChange={(event) =>
                          setDraft((current) => ({
                            ...current,
                            curatedSynopsis: event.target.value,
                          }))
                        }
                      />
                      <small>{draft.curatedSynopsis.length} / 4,000</small>
                    </label>
                    <div className="mediaReviewEditorPair">
                      <label>
                        Channel section
                        <select
                          disabled={Boolean(busyAction)}
                          value={draft.channelSection}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              channelSection: event.target.value,
                            }))
                          }
                        >
                          {selectedChannel.sectionOptions.map((option) => (
                            <option key={option}>{option}</option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Display order
                        <input
                          disabled={Boolean(busyAction)}
                          type="number"
                          min={0}
                          max={9999}
                          step={1}
                          value={draft.displayOrder}
                          onChange={(event) =>
                            setDraft((current) => ({
                              ...current,
                              displayOrder: event.target.value,
                            }))
                          }
                        />
                      </label>
                    </div>

                    <fieldset className="mediaReviewArtworkOptions" disabled={Boolean(busyAction)}>
                      <legend>Authentic poster artwork</legend>
                      <div>
                        {selectedChannel.artworkOptions.map((option) => (
                          <label
                            key={option.path}
                            className={draft.cardArtworkPath === option.path ? "selected" : ""}
                          >
                            <input
                              type="radio"
                              name="cardArtworkPath"
                              value={option.path}
                              checked={draft.cardArtworkPath === option.path}
                              onChange={() =>
                                setDraft((current) => ({
                                  ...current,
                                  cardArtworkPath: option.path,
                                }))
                              }
                            />
                            <img src={option.path} alt={option.label} />
                            <span>{option.label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <div className="mediaReviewDisclosure">
                      <span>Artwork disclosure</span>
                      <b>{selectedItem.editorial.artworkDisclosure}</b>
                    </div>
                    <div className="mediaReviewReleaseNote">
                      {selectedItem.editorial.approvedVersion > 0 &&
                        selectedItem.editorial.status === "draft" && (
                          <b>
                            Approved presentation v{selectedItem.editorial.approvedVersion} remains
                            live while draft v{selectedItem.editorial.version} stays private.{" "}
                          </b>
                        )}
                      {isPublic(selectedItem)
                        ? "This film is already public. Approving will update its visible TNGO title, synopsis, section, order and artwork immediately. Release and syndication controls remain untouched."
                        : "This film remains private. Approving prepares its presentation for a later, separate owner release decision and does not syndicate it."}
                    </div>
                    <div className="mediaReviewActions">
                      <button
                        type="button"
                        disabled={
                          !valid ||
                          busyAction !== "" ||
                          (!dirty && selectedItem.editorial.status === "draft")
                        }
                        onClick={() => void save("draft")}
                      >
                        {busyAction === "draft" ? "Saving…" : "Save draft"}
                      </button>
                      <button
                        className="approve"
                        type="button"
                        disabled={
                          !valid ||
                          busyAction !== "" ||
                          (!dirty && selectedItem.editorial.status === "approved")
                        }
                        onClick={() => void save("approved")}
                      >
                        {busyAction === "approved" ? "Approving…" : "Approve curation"}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="mediaReviewState compact">
                    <b>Select a film to begin.</b>
                  </div>
                )}
              </aside>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function draftFromItem(item: ReviewItem): EditorDraft {
  return {
    curatedTitle: item.editorial.curatedTitle,
    curatedSynopsis: item.editorial.curatedSynopsis,
    channelSection: item.editorial.channelSection,
    displayOrder: String(item.editorial.displayOrder),
    cardArtworkPath: item.editorial.cardArtworkPath,
  };
}

function isPlayable(item: ReviewItem) {
  return (
    item.playback.status === "stream_ready" &&
    item.playback.sourceKind === "mux" &&
    item.stream.assetStatus === "ready" &&
    item.stream.accessPolicy === "signed_required"
  );
}

function isPrivateStreamCandidate(item: ReviewItem) {
  const streamReady =
    item.playback.status === "stream_ready" &&
    item.playback.sourceKind === "mux" &&
    item.stream.assetStatus === "ready" &&
    item.stream.jobStatus === "ready" &&
    item.stream.accessPolicy === "signed_required";
  return Boolean(
    !streamReady &&
    item.rights.uploadId &&
    item.rights.declarationVersion >= 1 &&
    item.processingJobId &&
    item.archive.assetId &&
    item.archive.provider === "r2_owned" &&
    item.archive.verificationStatus === "verified" &&
    item.archive.verifiedAt &&
    new Set([
      "blocked_rights",
      "awaiting_archive_verification",
      "awaiting_provider",
      "awaiting_public_approval",
      "submitting",
      "processing",
      "provider_error",
      "failed",
    ]).has(item.stream.jobStatus ?? ""),
  );
}

function isAwaitingArchive(item: ReviewItem) {
  return !item.archive.assetId || item.archive.verificationStatus !== "verified";
}

function needsAttention(item: ReviewItem) {
  return Boolean(
    item.stream.errorCode ||
    item.playback.status === "stream_error" ||
    new Set(["provider_error", "processing_failed", "failed"]).has(item.stream.jobStatus ?? "") ||
    new Set(["integrity_quarantined", "processing_failed"]).has(item.archive.status ?? ""),
  );
}

function isPublic(item: ReviewItem) {
  return (
    item.release.inclusionStatus === "included_public" &&
    item.release.releaseStatus === "public_preview"
  );
}

function playbackLabel(item: ReviewItem) {
  if (isPlayable(item) && item.playback.sourceKind === "mux") return "Mux ready";
  if (needsAttention(item)) return "Mux attention";
  return "Playback preparing";
}

function displayStatus(value: string) {
  return value === "approved"
    ? "Curation approved"
    : value === "draft"
      ? "Curation draft"
      : "Unedited";
}

function replaceItemAndCounts(payload: ReviewPayload, item: ReviewItem): ReviewPayload {
  const items = payload.items.map((candidate) => (candidate.id === item.id ? item : candidate));
  return {
    ...payload,
    items,
    counts: {
      videos: items.length,
      approved: items.filter((candidate) => candidate.editorial.status === "approved").length,
      drafts: items.filter((candidate) => candidate.editorial.status === "draft").length,
      unedited: items.filter((candidate) => candidate.editorial.status === "unedited").length,
      playable: items.filter(isPlayable).length,
      awaitingArchive: items.filter(isAwaitingArchive).length,
    },
  };
}
