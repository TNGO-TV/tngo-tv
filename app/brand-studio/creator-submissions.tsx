"use client";
import { CreatorReleasePanel } from "./creator-release-panel";

import { useCallback, useEffect, useRef, useState } from "react";
import BrandMediaPrivatePreview from "./brand-media-private-preview";
import type { MediaRecord } from "./studio-app";

type Draft = {
  title: string;
  synopsis: string;
  revisionNotes: string;
  captionStatus: "missing" | "provided" | "not_required";
  captionText: string;
  captionReason: string;
};
type Submission = Draft & {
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
  submittedSnapshot: Draft | null;
  history?: {
    id: string;
    action: "created" | "saved" | "submitted" | "changes_requested" | "approved";
    revision: number;
    occurredAt: string;
    note: string;
  }[];
  historyTruncated?: boolean;
};
type Action = "save" | "submit" | "request_changes" | "approve";

const draftOf = (item: Submission): Draft => ({
  title: item.title,
  synopsis: item.synopsis,
  revisionNotes: item.revisionNotes,
  captionStatus: item.captionStatus,
  captionText: item.captionText,
  captionReason: item.captionReason,
});
const labels = {
  draft: "Working draft",
  submitted: "In Studio review",
  changes_requested: "Changes requested",
  approved: "Ready for Studio release",
};
const historyLabels = {
  created: "Draft created",
  saved: "Revision saved",
  submitted: "Submitted to Studio",
  changes_requested: "Changes requested",
  approved: "Approved for release",
};
function statusLabel(item: Submission) {
  return item.status === "approved" && !item.readiness.readyForRelease
    ? "Approved revision · readiness changed"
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
  const [items, setItems] = useState<Submission[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [mediaId, setMediaId] = useState("");
  const [reviewNote, setReviewNote] = useState("");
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

  const load = useCallback(async () => {
    const token = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const payload = await request<{ items: Submission[] }>(endpoint);
      if (!alive.current || token !== sequence.current) return;
      if (!Array.isArray(payload.items))
        throw new Error("The submission response was incomplete. Please retry.");
      setItems(payload.items);
      setLoaded(true);
    } catch (reason) {
      if (alive.current && token === sequence.current)
        setError(reason instanceof Error ? reason.message : "Submissions could not be loaded.");
    } finally {
      if (alive.current && token === sequence.current) setLoading(false);
    }
  }, [endpoint]);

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
    const payload = {
      action,
      version: selected.version,
      ...(action === "save" ? draft : {}),
      ...(["request_changes", "approve"].includes(action) ? { reviewNote } : {}),
    };
    try {
      const { item } = await request<{ item: Submission }>(
        `${endpoint}/${encodeURIComponent(selected.id)}`,
        { method: "PATCH", body: JSON.stringify(payload) },
      );
      if (!alive.current) return;
      setItems((current) => current.map((existing) => (existing.id === item.id ? item : existing)));
      setDraft(draftOf(item));
      setReviewNote("");
      setNotice(
        {
          save: "New working revision saved. The submitted snapshot and live film remain unchanged.",
          submit: "This exact revision was submitted to Studio.",
          request_changes: "Requested changes saved against the submitted revision.",
          approve:
            "Revision approved for the separate Studio release process. The film has not been published.",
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
    <div className="bsPortalOverview bsSubmissions">
      <div className="bsPortalLead">
        <div>
          <p className="bsPortalEyebrow">CREATOR WORKFLOW / SUBMISSION REVIEW</p>
          <h1>{selected?.title || "YOUR NEXT REVISION."}</h1>
          <p>
            Prepare a private draft, respond to review and follow its readiness for Studio release.
          </p>
        </div>
        <button
          className="bsPortalSecondary"
          type="button"
          onClick={openContent}
          disabled={dirty || Boolean(busy)}
        >
          Upload &amp; media library
        </button>
      </div>
      {error && (
        <div className="bsAlert isError" role="alert">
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
      {notice && (
        <div className="bsAlert isSuccess" role="status">
          {notice}
        </div>
      )}
      {loading ? (
        <section className="bsPortalPanel" role="status">
          Loading private submissions…
        </section>
      ) : (
        loaded && (
          <>
            <div className="bsPortalColumns">
              <section className="bsPortalPanel">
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
                      className="bsPortalSecondary"
                      type="submit"
                      disabled={!mediaId || Boolean(busy) || dirty}
                    >
                      {busy === "create" ? "Creating…" : "Create working draft"}
                    </button>
                  </form>
                )}
              </section>
              <aside className="bsPortalPanel">
                <h2>Live work stays separate</h2>
                <p>
                  Saving and submitting creates a private revision. Studio reviews the submitted
                  snapshot; the published film and its approved metadata stay in place.
                </p>
                <p>
                  Rights, playable media and captions are checked again when a revision is submitted
                  or approved.
                </p>
              </aside>
            </div>
            {selected && draft && (
              <div className="bsPortalColumns">
                <section className="bsPortalPanel">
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
                    <div className="bsPortalNotice">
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
                      <button className="bsPortalPrimary" type="submit" disabled={!dirty}>
                        {busy === "save" ? "Saving…" : "Save new working revision"}
                      </button>
                    </fieldset>
                  </form>
                  {selected.status === "submitted" && (
                    <p>
                      The submitted revision is locked during Studio review. You can create a new
                      working revision after a review decision.
                    </p>
                  )}
                  <button
                    className="bsPortalTextButton"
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
                <aside className="bsPortalStack">
                  {isOwner && creatorChannel && (
                    <CreatorReleasePanel
                      key={selected.id + ":" + selected.version}
                      submissionId={selected.id}
                      blocked={dirty || Boolean(busy)}
                    />
                  )}
                  <section className="bsPortalPanel">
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
                        className="bsPortalPrimary"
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
                    <section className="bsPortalPanel">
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
                  <section className="bsPortalPanel">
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
                    <section className="bsPortalPanel">
                      <h2>Studio decision</h2>
                      <label htmlFor="submission-review-note">Feedback for the creator</label>
                      <textarea
                        id="submission-review-note"
                        rows={4}
                        value={reviewNote}
                        onChange={(event) => setReviewNote(event.target.value)}
                        maxLength={2000}
                        disabled={Boolean(busy)}
                      />
                      <button
                        className="bsPortalSecondary"
                        type="button"
                        disabled={Boolean(busy) || dirty || !reviewNote.trim()}
                        onClick={() => void act("request_changes")}
                      >
                        Request changes
                      </button>
                      <button
                        className="bsPortalPrimary"
                        type="button"
                        disabled={
                          Boolean(busy) ||
                          dirty ||
                          !selected.readiness.readyToSubmit ||
                          selected.readiness.submittedMediaMatches === false ||
                          selected.readiness.releaseConsentReady === false
                        }
                        onClick={() => void act("approve")}
                      >
                        Approve for Studio release
                      </button>
                      <p>
                        Approval records the reviewed revision. Publication remains a separate
                        Studio action.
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
