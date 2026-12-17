"use client";
import "./studio-tools.css";
import { CreatorReleasePanel } from "./creator-release-panel";

import { useCallback, useEffect, useRef, useState } from "react";
import BrandMediaPrivatePreview from "./brand-media-private-preview";
import type { MediaRecord } from "./studio-app";
import "./submissions-tools.css";
import { CONTENT_CHECK_LABELS } from "../../lib/domain/content-check";
import {
  formatReadTime,
  parseReadTime,
  SPONSOR_READ_LABEL,
  sponsorReadCap,
  type SponsorRead,
  type SponsorReadSettings,
} from "../../lib/domain/sponsor-reads";

/** A sponsor read as typed in the editor: times as m:ss. */
type DraftRead = { start: string; end: string; sponsor: string };

type Draft = {
  title: string;
  synopsis: string;
  revisionNotes: string;
  captionStatus: "missing" | "provided" | "not_required";
  captionText: string;
  captionReason: string;
  sponsorReads: DraftRead[];
  sponsorReadsDeclared: boolean;
};
type Submission = Omit<Draft, "sponsorReads"> & {
  sponsorReads: SponsorRead[];
  sponsorReadsRequired?: boolean;
  sponsorReadRules?: SponsorReadSettings;
  durationMs?: number | null;
  id: string;
  mediaId: string;
  sourceTitle: string;
  status: "draft" | "submitted" | "changes_requested" | "approved";
  version: number;
  draftRevision: number;
  submittedRevision: number | null;
  reviewNote: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  updatedAt: string;
  readiness: {
    playbackReady: boolean;
    rightsReady: boolean;
    captionsReady: boolean;
    submittedMediaMatches?: boolean;
    releaseConsentReady?: boolean;
    readyForRelease?: boolean;
    blockers: string[];
    readyToSubmit: boolean;
  };
  submittedSnapshot:
    | (Omit<Draft, "sponsorReads" | "sponsorReadsDeclared"> & { sponsorReads?: SponsorRead[] })
    | null;
  history?: {
    id: string;
    action: "created" | "saved" | "submitted" | "changes_requested" | "approved";
    revision: number;
    occurredAt: string;
    note: string;
  }[];
  historyTruncated?: boolean;
};
type Action = "save" | "submit" | "remove" | "clear" | "sendBack";

/** The review's fixed note when a video has a sponsor read its creator did not mark. */
const UNMARKED_SPONSOR_READ =
  "This video has a sponsor read that is not marked. Mark every sponsor read (start, end and sponsor), then submit again.";

const draftOf = (item: Submission): Draft => ({
  title: item.title,
  synopsis: item.synopsis,
  revisionNotes: item.revisionNotes,
  captionStatus: item.captionStatus,
  captionText: item.captionText,
  captionReason: item.captionReason,
  sponsorReads: (item.sponsorReads ?? []).map((read) => ({
    start: formatReadTime(read.startMs),
    end: formatReadTime(read.endMs),
    sponsor: read.sponsor,
  })),
  sponsorReadsDeclared: Boolean(item.sponsorReadsDeclared),
});

/** Converts typed reads for the server; throws a readable message on a malformed time. */
function readsForServer(reads: DraftRead[]): SponsorRead[] {
  return reads.map((read, index) => {
    const startMs = parseReadTime(read.start);
    const endMs = parseReadTime(read.end);
    if (startMs === null || endMs === null)
      throw new Error(`Sponsor read ${index + 1}: enter start and end as minutes:seconds.`);
    return { startMs, endMs, sponsor: read.sponsor };
  });
}
const labels = {
  draft: "Working draft",
  submitted: CONTENT_CHECK_LABELS.pending,
  changes_requested: CONTENT_CHECK_LABELS.removed,
  approved: CONTENT_CHECK_LABELS.cleared,
};
const historyLabels = {
  created: "Draft created",
  saved: "Revision saved",
  submitted: "Submitted for the content check",
  changes_requested: CONTENT_CHECK_LABELS.removed,
  approved: CONTENT_CHECK_LABELS.cleared,
};
function statusLabel(item: Submission) {
  return item.status === "approved" && !item.readiness.readyForRelease
    ? "Cleared revision · readiness changed"
    : labels[item.status];
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      accept: "application/json",
      ...(init?.body ? { "content-type": "application/json" } : {}),
    },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const failure =
      result && typeof result === "object"
        ? (result as { message?: string; error?: { message?: string } })
        : {};
    throw new Error(
      failure.message || failure.error?.message || "Submissions could not be loaded. Please retry.",
    );
  }
  return result as T;
}

export default function CreatorSubmissions({
  channelSlug,
  media,
  canEdit,
  isOwner,
  creatorChannel = false,
  openContent,
}: {
  channelSlug: string;
  media: MediaRecord[];
  canEdit: boolean;
  isOwner: boolean;
  creatorChannel?: boolean;
  openContent: () => void;
}) {
  const endpoint = `/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/submissions`;
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [items, setItems] = useState<Submission[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mediaId, setMediaId] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [sponsorReadsChecked, setSponsorReadsChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const sequence = useRef(0);
  const alive = useRef(true);
  const selected = items.find((item) => item.id === selectedId);
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<{ mediaId: string; vtt: string }>).detail;
      if (
        !canEdit ||
        !selected ||
        detail?.mediaId !== selected.mediaId ||
        typeof detail.vtt !== "string"
      )
        return;
      setDraft((current) =>
        current
          ? { ...current, captionStatus: "provided", captionText: detail.vtt, captionReason: "" }
          : current,
      );
      setNotice("Captions loaded. Save and submit for review.");
    };
    window.addEventListener("studio:captions", receive);
    return () => window.removeEventListener("studio:captions", receive);
  }, [canEdit, selected]);
  const dirty = Boolean(
    selected && draft && JSON.stringify(draft) !== JSON.stringify(draftOf(selected)),
  );

  const load = useCallback(
    async (cursor?: string) => {
      const token = ++sequence.current;
      setLoading(true);
      setError("");
      try {
        const payload = await request<{ items: Submission[]; nextCursor?: string | null }>(
          endpoint + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
        );
        if (!alive.current || token !== sequence.current) return;
        if (!Array.isArray(payload.items))
          throw new Error("The submission response was incomplete. Please retry.");
        setItems((previous) =>
          cursor
            ? [...previous, ...payload.items].filter(
                (item, index, all) => all.findIndex((row) => row.id === item.id) === index,
              )
            : payload.items,
        );
        setNextCursor(payload.nextCursor ?? null);
        setLoaded(true);
      } catch (reason) {
        if (alive.current && token === sequence.current)
          setError(reason instanceof Error ? reason.message : "Submissions could not be loaded.");
      } finally {
        if (alive.current && token === sequence.current) setLoading(false);
      }
    },
    [endpoint],
  );

  useEffect(() => {
    alive.current = true;
    // Loading is initiated on entry; state updates reflect the server request.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    return () => {
      alive.current = false;
      sequence.current += 1;
    };
  }, [load]);

  function select(item: Submission) {
    setSelectedId(item.id);
    setDraft(draftOf(item));
    setReviewNote("");
    setSponsorReadsChecked(false);
    setError("");
    setNotice("");
  }
  function field<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
    setNotice("");
  }
  async function create() {
    if (!mediaId || busy) return;
    setBusy("create");
    setError("");
    try {
      const { item } = await request<{ item: Submission }>(endpoint, {
        method: "POST",
        body: JSON.stringify({ mediaId }),
      });
      if (!alive.current) return;
      setItems((current) => [item, ...current.filter((existing) => existing.id !== item.id)]);
      select(item);
      setNotice("Private working draft created.");
    } catch (reason) {
      if (alive.current)
        setError(reason instanceof Error ? reason.message : "Draft could not be created.");
    } finally {
      if (alive.current) setBusy("");
    }
  }
  async function act(action: Action) {
    if (!selected || !draft || busy) return;
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const payload = {
        // Sending a video back for an unmarked read uses the review's send-back decision.
        action: action === "sendBack" ? "remove" : action,
        version: selected.version,
        ...(action === "save"
          ? {
              ...draft,
              sponsorReads: readsForServer(draft.sponsorReads),
            }
          : {}),
        ...(["remove", "clear"].includes(action) ? { reviewNote } : {}),
        ...(action === "sendBack" ? { reviewNote: UNMARKED_SPONSOR_READ } : {}),
        ...(action === "clear" && selected.sponsorReadsRequired ? { sponsorReadsChecked } : {}),
      };
      const { item } = await request<{ item: Submission }>(
        `${endpoint}/${encodeURIComponent(selected.id)}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      if (!alive.current) return;
      setItems((current) => current.map((existing) => (existing.id === item.id ? item : existing)));
      setDraft(draftOf(item));
      setReviewNote("");
      setSponsorReadsChecked(false);
      setNotice(
        {
          save: "New working revision saved. The submitted snapshot and live film remain unchanged.",
          submit: "This exact revision was submitted for the content check.",
          remove: "The submitted revision was removed as illegal.",
          clear: "The revision passed the content check. The film has not been published.",
          sendBack: "The video was sent back to mark its sponsor reads.",
        }[action],
      );
    } catch (reason) {
      if (alive.current)
        setError(
          reason instanceof Error ? reason.message : "The action failed. Your draft is retained.",
        );
    } finally {
      if (alive.current) setBusy("");
    }
  }
  async function reloadSelected() {
    // Explicit reload is the only operation allowed to discard unsaved form changes.
    const currentId = selectedId;
    setBusy("reload");
    setError("");
    try {
      const payload = await request<{ items: Submission[] }>(endpoint);
      if (!alive.current) return;
      const current = payload.items.find((item) => item.id === currentId);
      setItems(payload.items);
      if (current) select(current);
      else {
        setSelectedId("");
        setDraft(null);
      }
    } catch (reason) {
      if (alive.current)
        setError(
          reason instanceof Error ? reason.message : "Reload failed. Your draft is retained.",
        );
    } finally {
      if (alive.current) setBusy("");
    }
  }
  async function importCaptions(file: File) {
    if (!selected || !draft || !canEdit || busy || selected.status === "submitted") return;
    setBusy("captions");
    setError("");
    setNotice("");
    try {
      if (!/\.vtt$/i.test(file.name)) throw new Error("Choose a WebVTT (.vtt) caption file.");
      if (file.size > 48 * 1024) throw new Error("The caption file must be 48 KiB or smaller.");
      const text = (await file.text()).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
      if (!alive.current) return;
      if (text.length > 32000)
        throw new Error("The caption file exceeds the editor limit of 32,000 characters.");
      if (!/^WEBVTT(?:[ \t][^\n]*)?\n\n/.test(text))
        throw new Error("The caption file must start with WEBVTT and a blank line.");
      setDraft((current) =>
        current
          ? { ...current, captionStatus: "provided", captionText: text, captionReason: "" }
          : current,
      );
      setNotice(
        "Caption file loaded into your draft. Save the revision to store it privately for review.",
      );
    } catch (reason) {
      if (alive.current)
        setError(
          reason instanceof Error
            ? reason.message
            : "The caption file could not be read. Your draft is retained.",
        );
    } finally {
      if (alive.current) setBusy("");
    }
  }

  return (
    <div className="bsSubmissions">
      <div className="studioActions">
        <h2>{selected?.title || "Submissions"}</h2>
        <button
          className="isQuiet"
          type="button"
          onClick={openContent}
          disabled={dirty || Boolean(busy)}
        >
          Upload &amp; media library
        </button>
      </div>
      {error && (
        <div role="alert">
          <span>
            {error} {dirty ? "Your unsaved changes are still here." : ""}
          </span>
          {!loaded && (
            <button type="button" onClick={() => void load()}>
              Retry submissions
            </button>
          )}
        </div>
      )}
      {nextCursor && (
        <button
          type="button"
          disabled={loading || Boolean(busy)}
          onClick={() => void load(nextCursor)}
        >
          Load more submissions
        </button>
      )}
      {notice && <div role="status">{notice}</div>}
      {loading ? (
        <section role="status">Loading private submissions…</section>
      ) : (
        loaded && (
          <>
            <div className="bsSubmissionColumns">
              <section>
                <header>
                  <h2>Your submissions</h2>
                  <span>{items.length} total</span>
                </header>
                {items.length ? (
                  <ul className="bsSubmissionList">
                    {items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          aria-pressed={item.id === selectedId}
                          disabled={Boolean(busy) || dirty}
                          onClick={() => select(item)}
                        >
                          <strong>{item.title}</strong>
                          <span>
                            {statusLabel(item)} · Working revision {item.draftRevision}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    No submissions yet. Create a private draft from a film in your channel library.
                  </p>
                )}
                {canEdit && (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void create();
                    }}
                  >
                    <label htmlFor="submission-media">Film from your channel</label>
                    <select
                      id="submission-media"
                      value={mediaId}
                      disabled={Boolean(busy) || dirty}
                      onChange={(event) => setMediaId(event.target.value)}
                      required
                    >
                      <option value="">Choose a film</option>
                      {media
                        .filter((item) =>
                          ["video", "film"].includes(item.mediaKind || item.kind || "video"),
                        )
                        .map((item) => (
                          <option value={item.id} key={item.id}>
                            {item.title}
                          </option>
                        ))}
                    </select>
                    <button
                      className="isQuiet"
                      type="submit"
                      disabled={!mediaId || Boolean(busy) || dirty}
                    >
                      {busy === "create" ? "Creating…" : "Create working draft"}
                    </button>
                  </form>
                )}
              </section>
              <aside>
                <h2>Live work stays separate</h2>
                <p>
                  Saving and submitting creates a private revision. TNGO checks the submitted
                  snapshot for illegal content only; the published film stays in place.
                </p>
                <p>
                  Rights, playable media and captions are checked again when a revision is submitted
                  or cleared.
                </p>
              </aside>
            </div>
            {selected && draft && (
              <div className="bsSubmissionColumns">
                <section>
                  <header>
                    <h2>{selected.title}</h2>
                    <span>{statusLabel(selected)}</span>
                  </header>
                  <div className="bsSubmissionPreview" aria-label="Private film review">
                    <span>
                      {selected.readiness.playbackReady
                        ? "PRIVATE FILM PREVIEW"
                        : "Private playback is not ready yet"}
                    </span>
                    {selected.readiness.playbackReady && (
                      <BrandMediaPrivatePreview
                        key={selected.mediaId}
                        channelSlug={channelSlug}
                        mediaId={selected.mediaId}
                        title={selected.title}
                        artwork={null}
                        disclosure="Private channel review. This preview plays the current source film; revision captions are reviewed separately below."
                      />
                    )}
                  </div>
                  <p>
                    Preview the current source film privately. Caption-only changes can be saved
                    without replacing the film.
                  </p>
                  <p>
                    Working revision {selected.draftRevision} · Submitted revision{" "}
                    {selected.submittedRevision ?? "none"}
                    {dirty ? " · Unsaved changes" : ""}
                  </p>
                  {selected.reviewNote && (
                    <div className="studioNotice">
                      <p>
                        <strong>Studio feedback:</strong> {selected.reviewNote}
                      </p>
                    </div>
                  )}
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void act("save");
                    }}
                  >
                    <fieldset
                      disabled={!canEdit || Boolean(busy) || selected.status === "submitted"}
                    >
                      <legend>Working draft</legend>
                      <label htmlFor="submission-title">Film title</label>
                      <input
                        id="submission-title"
                        value={draft.title}
                        onChange={(event) => field("title", event.target.value)}
                        maxLength={160}
                        required
                      />
                      <label htmlFor="submission-synopsis">Synopsis</label>
                      <textarea
                        id="submission-synopsis"
                        rows={4}
                        value={draft.synopsis}
                        onChange={(event) => field("synopsis", event.target.value)}
                        maxLength={4000}
                      />
                      <label htmlFor="submission-notes">What changed in this revision?</label>
                      <textarea
                        id="submission-notes"
                        rows={3}
                        value={draft.revisionNotes}
                        onChange={(event) => field("revisionNotes", event.target.value)}
                        maxLength={2000}
                      />
                      <label htmlFor="submission-captions">Caption readiness</label>
                      <select
                        id="submission-captions"
                        value={draft.captionStatus}
                        onChange={(event) =>
                          field("captionStatus", event.target.value as Draft["captionStatus"])
                        }
                      >
                        <option value="missing">Captions still needed</option>
                        <option value="provided">Provide WebVTT captions</option>
                        <option value="not_required">
                          No spoken or meaningful audio — explain
                        </option>
                      </select>
                      {draft.captionStatus === "provided" && (
                        <>
                          <label htmlFor="submission-vtt-file">
                            Load replacement captions (.vtt)
                          </label>
                          <input
                            id="submission-vtt-file"
                            type="file"
                            accept=".vtt,text/vtt"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              event.target.value = "";
                              if (file) void importCaptions(file);
                            }}
                          />
                          <small>
                            48 KiB maximum. Loading a file changes this draft; save it to store the
                            revision.
                          </small>
                          <label htmlFor="submission-vtt">WebVTT caption text</label>
                          <textarea
                            id="submission-vtt"
                            className="bsCaptionText"
                            rows={8}
                            value={draft.captionText}
                            onChange={(event) => field("captionText", event.target.value)}
                            maxLength={32000}
                            placeholder={"WEBVTT\n\n00:00.000 --> 00:02.000\nCaption text"}
                            required
                          />
                          <small>
                            Captions stay private with this revision until Studio release.
                          </small>
                        </>
                      )}
                      {draft.captionStatus === "not_required" && (
                        <>
                          <label htmlFor="submission-caption-reason">
                            Why are captions unnecessary?
                          </label>
                          <textarea
                            id="submission-caption-reason"
                            rows={3}
                            value={draft.captionReason}
                            onChange={(event) => field("captionReason", event.target.value)}
                            maxLength={1000}
                            required
                          />
                        </>
                      )}
                      {selected.sponsorReadsRequired && (
                        <fieldset className="bsSponsorReads">
                          <legend>Sponsor reads</legend>
                          {selected.sponsorReadRules && (
                            <p>
                              Mark every sponsor read in the video. Each is labelled “
                              {SPONSOR_READ_LABEL}” for viewers, and paid members can skip it. A
                              video under {selected.sponsorReadRules.longFromMinutes} minutes may
                              have {selected.sponsorReadRules.shortVideoMax}; a longer video up to{" "}
                              {selected.sponsorReadRules.longVideoMax}; each read{" "}
                              {selected.sponsorReadRules.maxSeconds} seconds or less.
                            </p>
                          )}
                          <label>
                            <input
                              type="radio"
                              name="submission-sponsor-reads"
                              checked={draft.sponsorReadsDeclared && !draft.sponsorReads.length}
                              onChange={() => {
                                field("sponsorReads", []);
                                field("sponsorReadsDeclared", true);
                              }}
                            />{" "}
                            This video has no sponsor reads
                          </label>
                          <label>
                            <input
                              type="radio"
                              name="submission-sponsor-reads"
                              checked={draft.sponsorReads.length > 0}
                              onChange={() => {
                                field("sponsorReads", [{ start: "", end: "", sponsor: "" }]);
                                field("sponsorReadsDeclared", true);
                              }}
                            />{" "}
                            This video has sponsor reads
                          </label>
                          {draft.sponsorReads.map((read, index) => (
                            <div key={index} className="bsSponsorRead">
                              {(["start", "end"] as const).map((edge) => (
                                <label key={edge}>
                                  {edge === "start" ? "Starts at" : "Ends at"}
                                  <input
                                    inputMode="numeric"
                                    placeholder="m:ss"
                                    value={read[edge]}
                                    onChange={(event) =>
                                      field(
                                        "sponsorReads",
                                        draft.sponsorReads.map((value, at) =>
                                          at === index
                                            ? { ...value, [edge]: event.target.value }
                                            : value,
                                        ),
                                      )
                                    }
                                    required
                                  />
                                </label>
                              ))}
                              <label>
                                Sponsor
                                <input
                                  value={read.sponsor}
                                  maxLength={80}
                                  onChange={(event) =>
                                    field(
                                      "sponsorReads",
                                      draft.sponsorReads.map((value, at) =>
                                        at === index
                                          ? { ...value, sponsor: event.target.value }
                                          : value,
                                      ),
                                    )
                                  }
                                  required
                                />
                              </label>
                              <button
                                className="isQuiet"
                                type="button"
                                onClick={() =>
                                  field(
                                    "sponsorReads",
                                    draft.sponsorReads.filter((_, at) => at !== index),
                                  )
                                }
                              >
                                Remove read
                              </button>
                            </div>
                          ))}
                          {draft.sponsorReads.length > 0 &&
                            draft.sponsorReads.length <
                              (selected.sponsorReadRules
                                ? selected.durationMs
                                  ? sponsorReadCap(selected.durationMs, selected.sponsorReadRules)
                                  : selected.sponsorReadRules.longVideoMax
                                : 2) && (
                              <button
                                className="isQuiet"
                                type="button"
                                onClick={() =>
                                  field("sponsorReads", [
                                    ...draft.sponsorReads,
                                    { start: "", end: "", sponsor: "" },
                                  ])
                                }
                              >
                                Add another read
                              </button>
                            )}
                        </fieldset>
                      )}
                      <button type="submit" disabled={!dirty}>
                        {busy === "save" ? "Saving…" : "Save new working revision"}
                      </button>
                    </fieldset>
                  </form>
                  {selected.status === "submitted" && (
                    <p>
                      The submitted revision is locked during the content check. You can create a
                      new working revision after a review decision.
                    </p>
                  )}
                  <button
                    className="isQuiet"
                    type="button"
                    onClick={() => void reloadSelected()}
                    disabled={Boolean(busy)}
                  >
                    {dirty ? "Discard unsaved edits and reload" : "Reload current server version"}
                  </button>
                  {dirty && (
                    <p role="status">
                      Save or discard your changes before selecting another submission or submitting
                      this revision.
                    </p>
                  )}
                </section>
                <aside className="bsSubmissionStack">
                  {isOwner && creatorChannel && (
                    <CreatorReleasePanel
                      key={selected.id + ":" + selected.version}
                      submissionId={selected.id}
                      blocked={dirty || Boolean(busy)}
                    />
                  )}
                  <section>
                    <h2>Submission readiness</h2>
                    <ul className="bsReadinessList">
                      <li>
                        Private playback{" "}
                        <strong>
                          {selected.readiness.playbackReady ? "Ready" : "Action required"}
                        </strong>
                      </li>
                      <li>
                        Rights declaration{" "}
                        <strong>
                          {selected.readiness.rightsReady ? "Ready" : "Action required"}
                        </strong>
                      </li>
                      <li>
                        Public release permission{" "}
                        <strong>
                          {selected.readiness.releaseConsentReady
                            ? "Recorded"
                            : "Required before release approval"}
                        </strong>
                      </li>
                      <li>
                        Saved captions{" "}
                        <strong>
                          {selected.readiness.captionsReady ? "Ready" : "Action required"}
                        </strong>
                      </li>
                    </ul>
                    {selected.submittedSnapshot &&
                      selected.readiness.submittedMediaMatches === false && (
                        <p role="status">
                          Media or rights changed after this revision was submitted. Studio must
                          request a new revision before release approval.
                        </p>
                      )}
                    {selected.readiness.blockers.length > 0 && (
                      <ul>
                        {selected.readiness.blockers.map((blocker) => (
                          <li key={blocker}>{blocker}</li>
                        ))}
                      </ul>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        disabled={
                          dirty ||
                          Boolean(busy) ||
                          !selected.readiness.readyToSubmit ||
                          selected.status === "submitted" ||
                          selected.submittedRevision === selected.draftRevision
                        }
                        onClick={() => void act("submit")}
                      >
                        {busy === "submit" ? "Submitting…" : "Submit saved revision"}
                      </button>
                    )}
                  </section>
                  {selected.submittedSnapshot && (
                    <section>
                      <h2>Submitted snapshot · {selected.submittedRevision}</h2>
                      <h3>{selected.submittedSnapshot.title}</h3>
                      <p>{selected.submittedSnapshot.synopsis || "No synopsis supplied."}</p>
                      <p>
                        {selected.submittedSnapshot.revisionNotes || "No revision notes supplied."}
                      </p>
                      <p>
                        Caption status:{" "}
                        {selected.submittedSnapshot.captionStatus.replaceAll("_", " ")}
                      </p>
                      {selected.sponsorReadsRequired && (
                        <p>
                          Sponsor reads:{" "}
                          {selected.submittedSnapshot.sponsorReads?.length
                            ? selected.submittedSnapshot.sponsorReads
                                .map(
                                  (read) =>
                                    `${formatReadTime(read.startMs)}–${formatReadTime(read.endMs)} ${read.sponsor}`,
                                )
                                .join("; ")
                            : "none marked"}
                        </p>
                      )}
                      <details>
                        <summary>Review submitted captions</summary>
                        <pre className="bsCaptionSnapshot">
                          {selected.submittedSnapshot.captionText ||
                            selected.submittedSnapshot.captionReason ||
                            "No captions recorded."}
                        </pre>
                      </details>
                    </section>
                  )}
                  <section>
                    <h2>Version history</h2>
                    {selected.history?.length ? (
                      <ol className="bsRevisionHistory">
                        {[...selected.history].reverse().map((entry) => (
                          <li key={entry.id}>
                            <strong>
                              {historyLabels[entry.action]} · Revision {entry.revision}
                            </strong>
                            <time dateTime={entry.occurredAt}>
                              {entry.occurredAt
                                .replace("T", " ")
                                .replace(/\.\d+Z$/, " UTC")
                                .replace(/Z$/, " UTC")}
                            </time>
                            {entry.note && <p>{entry.note}</p>}
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p>No revision history is available.</p>
                    )}
                    {selected.historyTruncated && (
                      <small>Showing the latest 100 history entries.</small>
                    )}
                  </section>
                  {isOwner && selected.status === "submitted" && (
                    <section>
                      <h2>Content check</h2>
                      <label htmlFor="submission-review-note">Reason for removal</label>
                      <textarea
                        id="submission-review-note"
                        rows={4}
                        value={reviewNote}
                        onChange={(event) => setReviewNote(event.target.value)}
                        maxLength={2000}
                        disabled={Boolean(busy)}
                      />
                      <button
                        className="isQuiet"
                        type="button"
                        disabled={Boolean(busy) || dirty || !reviewNote.trim()}
                        onClick={() => void act("remove")}
                      >
                        Remove as illegal
                      </button>
                      {selected.sponsorReadsRequired && (
                        <>
                          <label>
                            <input
                              type="checkbox"
                              checked={sponsorReadsChecked}
                              onChange={(event) => setSponsorReadsChecked(event.target.checked)}
                              disabled={Boolean(busy)}
                            />{" "}
                            I watched the video: every sponsor read is marked
                          </label>
                          <button
                            className="isQuiet"
                            type="button"
                            disabled={Boolean(busy) || dirty}
                            onClick={() => void act("sendBack")}
                          >
                            Send back: unmarked sponsor read
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={
                          Boolean(busy) ||
                          dirty ||
                          !selected.readiness.readyToSubmit ||
                          selected.readiness.submittedMediaMatches === false ||
                          selected.readiness.releaseConsentReady === false ||
                          (Boolean(selected.sponsorReadsRequired) && !sponsorReadsChecked)
                        }
                        onClick={() => void act("clear")}
                      >
                        Clear
                      </button>
                      <p>
                        TNGO checks only for illegal content. Clearing records the checked revision;
                        publication remains a separate Studio action.
                      </p>
                    </section>
                  )}
                </aside>
              </div>
            )}
          </>
        )
      )}
    </div>
  );
}
