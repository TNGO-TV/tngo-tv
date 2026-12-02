"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  titleFromVideoFilename,
  type DirectStreamQueueResult,
} from "../../lib/client/stream-upload-pipeline";
import { uploadStudioMuxQueue as uploadDirectStreamQueue } from "../../lib/client/studio-mux-upload-pipeline";
import { MuxUploadStatus } from "./mux-upload-status";
import type { UploadProgress } from "../../lib/client/media-upload-pipeline";
import { uploadStandardProblem } from "../../lib/domain/upload-standard";

type StoredChannelRole = "owner" | "brand_admin" | "brand_editor" | "brand_viewer";

type SelectedVideo = {
  key: string;
  file: File;
  title: string;
  label: string;
  durationSeconds: number | null;
  width: number | null;
  height: number | null;
  orientation: "landscape" | "portrait" | "square" | null;
};

type Props = {
  channel: { id: string; slug: string; name: string; role: StoredChannelRole };
  disclosure: string;
  isOwner: boolean;
  onComplete: () => Promise<void> | void;
};

type ActiveDirectUpload = {
  id: string;
  title: string;
  filename: string;
  byteSize: number;
  status: string;
  createdAt: string;
  expiresAt: string;
  initiatedBy?: string;
};

const categories = [
  ["product_overview", "Feature / product overview"],
  ["setup", "Setup / familiarisation"],
  ["cleaning", "Cleaning / care"],
  ["maintenance", "Maintenance / how it works"],
  ["safety_101", "Education / safety"],
  ["promotion", "Trailer / promotion"],
  ["event", "Event"],
  ["behind_the_scenes", "Behind the scenes"],
] as const;

function formatBytes(value: number) {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  return `${Math.max(1, Math.round(value / 1024))} KiB`;
}

function inspectVideoMetadata(file: File) {
  return new Promise<{
    durationSeconds: number;
    width: number;
    height: number;
    orientation: "landscape" | "portrait" | "square";
  } | null>((resolve) => {
    const video = document.createElement("video");
    const objectUrl = URL.createObjectURL(file);
    let settled = false;
    const finish = (
      metadata: {
        durationSeconds: number;
        width: number;
        height: number;
        orientation: "landscape" | "portrait" | "square";
      } | null,
    ) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(objectUrl);
      resolve(metadata);
    };
    const timer = window.setTimeout(() => finish(null), 15_000);
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const duration = Number(video.duration);
      const width = Number(video.videoWidth);
      const height = Number(video.videoHeight);
      if (
        !Number.isFinite(duration) ||
        duration <= 0 ||
        !Number.isSafeInteger(width) ||
        width <= 0 ||
        !Number.isSafeInteger(height) ||
        height <= 0
      ) {
        finish(null);
        return;
      }
      finish({
        durationSeconds: duration,
        width,
        height,
        orientation: width === height ? "square" : width > height ? "landscape" : "portrait",
      });
    };
    video.onerror = () => finish(null);
    video.src = objectUrl;
  });
}

export default function ChannelMediaUploader({ channel, disclosure, isOwner, onComplete }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const uploadControllerRef = useRef<AbortController | null>(null);
  const [shortFormUpload, setShortFormUpload] = useState(false);
  const [videos, setVideos] = useState<SelectedVideo[]>([]);
  const [category, setCategory] = useState("product_overview");
  const [synopsis, setSynopsis] = useState("");
  const [modelNames, setModelNames] = useState("");
  const [rightsOwner, setRightsOwner] = useState(channel.name);
  const [musicRightsStatus, setMusicRightsStatus] = useState<
    "unconfirmed" | "none" | "owned" | "licensed"
  >("unconfirmed");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(false);
  const [working, setWorking] = useState(false);
  const [inspectingFiles, setInspectingFiles] = useState(false);
  const [progress, setProgress] = useState<Record<string, UploadProgress>>({});
  const [results, setResults] = useState<DirectStreamQueueResult[]>([]);
  const [error, setError] = useState("");
  const [selectionNotice, setSelectionNotice] = useState("");
  const [activeUploads, setActiveUploads] = useState<ActiveDirectUpload[]>([]);
  const [cancellingUpload, setCancellingUpload] = useState("");

  const canUpload = channel.role !== "brand_viewer";
  const canDeclareRights = channel.role === "owner" || channel.role === "brand_admin";
  const totalBytes = useMemo(
    () => videos.reduce((total, video) => total + video.file.size, 0),
    [videos],
  );

  const loadActiveUploads = useCallback(async () => {
    if (!canUpload) return;
    try {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channel.slug)}/stream-uploads`,
        { cache: "no-store", headers: { accept: "application/json" } },
      );
      if (!response.ok) return;
      const payload = (await response.json()) as { uploads?: ActiveDirectUpload[] };
      setActiveUploads(Array.isArray(payload.uploads) ? payload.uploads : []);
    } catch {
      // The selected originals remain usable even if recovery status is temporarily unavailable.
    }
  }, [canUpload, channel.slug]);

  useEffect(() => {
    // Recovery state is updated only after the channel-scoped request resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadActiveUploads();
  }, [loadActiveUploads]);

  useEffect(() => {
    if (!working) return;
    const protectTransfer = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protectTransfer);
    return () => window.removeEventListener("beforeunload", protectTransfer);
  }, [working]);

  const chooseFiles = async (files: FileList | null) => {
    const allFiles = Array.from(files ?? []);
    const supportedFiles = allFiles.filter(
      (file) =>
        !file.name.toLowerCase().endsWith(".m4v") && file.type.toLowerCase() !== "video/x-m4v",
    );
    const seenFiles = new Set<string>();
    const uniqueFiles = supportedFiles.filter((file) => {
      const identity = `${file.name}\u0000${file.size}\u0000${file.lastModified}\u0000${file.type}`;
      if (seenFiles.has(identity)) return false;
      seenFiles.add(identity);
      return true;
    });
    const selected = uniqueFiles.slice(0, 20);
    const rejectedM4v = allFiles.length - supportedFiles.length;
    const duplicateFiles = supportedFiles.length - uniqueFiles.length;
    const overLimit = Math.max(0, uniqueFiles.length - selected.length);
    setInspectingFiles(true);
    const inspected = await Promise.all(
      selected.map(async (file, index) => {
        const metadata = await inspectVideoMetadata(file);
        return {
          key: `${file.name}:${file.size}:${file.lastModified}:${index}`,
          file,
          title: titleFromVideoFilename(file.name),
          label: "",
          durationSeconds: metadata?.durationSeconds ?? null,
          width: metadata?.width ?? null,
          height: metadata?.height ?? null,
          orientation: metadata?.orientation ?? null,
        };
      }),
    );
    setVideos(inspected);
    setInspectingFiles(false);
    setResults([]);
    setProgress({});
    const notices = [];
    if (rejectedM4v > 0)
      notices.push(
        `${rejectedM4v} M4V file${rejectedM4v === 1 ? " was" : "s were"} not added; export as MP4 or MOV.`,
      );
    if (duplicateFiles > 0)
      notices.push(
        `${duplicateFiles} duplicate selection${duplicateFiles === 1 ? " was" : "s were"} not added to the queue twice.`,
      );
    if (overLimit > 0)
      notices.push(
        `20-file queue limit: ${overLimit} additional file${overLimit === 1 ? " was" : "s were"} not added.`,
      );
    setSelectionNotice(notices.join(" "));
    setError("");
  };

  const cancelStoredUpload = async (uploadId: string) => {
    setCancellingUpload(uploadId);
    setError("");
    try {
      const response = await fetch(
        `/api/brand-studio/channels/${encodeURIComponent(channel.slug)}/stream-uploads/${encodeURIComponent(uploadId)}`,
        { method: "DELETE", headers: { accept: "application/json" } },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          message?: string;
          error?: { message?: string };
        } | null;
        throw new Error(
          payload?.error?.message ||
            payload?.message ||
            "The unfinished transfer could not be cancelled.",
        );
      }
      await loadActiveUploads();
      await onComplete();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The unfinished transfer could not be cancelled.",
      );
    } finally {
      setCancellingUpload("");
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canUpload || videos.length === 0) return;
    if (
      videos.some(
        (video) =>
          !video.title.trim() ||
          !video.durationSeconds ||
          video.durationSeconds > 14_400 ||
          !video.orientation,
      )
    ) {
      setError("Confirm a title, runtime and landscape, portrait or square format for every film.");
      return;
    }
    const formatProblem = videos
      .map((video) =>
        uploadStandardProblem(
          shortFormUpload ? "story" : "film",
          video.width,
          video.height,
          video.durationSeconds,
        ),
      )
      .find(Boolean);
    if (formatProblem) {
      setError(formatProblem);
      return;
    }
    setWorking(true);
    setError("");
    setResults([]);
    const uploadController = new AbortController();
    uploadControllerRef.current = uploadController;
    try {
      const selectedVideos = [...videos];
      const queue = selectedVideos.map((video) => {
        if (!video.durationSeconds || !video.orientation) {
          throw new Error("Confirm the runtime and format for every film.");
        }
        return {
          file: video.file,
          metadata: {
            format: shortFormUpload ? ("story" as const) : ("film" as const),
            channelId: channel.id,
            channelSlug: channel.slug,
            title: video.title,
            synopsis: video.label.trim() || synopsis,
            contentCategory: category,
            modelNames: modelNames
              .split(",")
              .map((value) => value.trim())
              .filter(Boolean),
            rightsOwner,
            rightsConfirmed: canDeclareRights && rightsConfirmed,
            musicRightsStatus: canDeclareRights ? musicRightsStatus : ("unconfirmed" as const),
            publicReleaseConfirmed: canDeclareRights && publicReleaseConfirmed,
            commercialDisclosure: disclosure,
            durationSeconds: video.durationSeconds,
            width: video.width,
            height: video.height,
            orientation: video.orientation,
          },
        };
      });
      let storage: Storage | null = null;
      try {
        storage = window.localStorage;
      } catch {
        storage = null;
      }
      const uploaded = await uploadDirectStreamQueue(queue, {
        storage,
        signal: uploadController.signal,
        onFileProgress: (index, value) => {
          const key = selectedVideos[index]?.key;
          if (key) setProgress((current) => ({ ...current, [key]: value }));
        },
      });
      setResults(uploaded);
      if (uploaded.some((result) => result.ok)) await onComplete();
      const succeeded = new Set(
        uploaded.filter((result) => result.ok).map((result) => result.index),
      );
      if (succeeded.size > 0) {
        setVideos(selectedVideos.filter((_, index) => !succeeded.has(index)));
      }
      if (uploaded.every((result) => result.ok)) {
        if (inputRef.current) inputRef.current.value = "";
      }
      if (uploaded.some((result) => !result.ok && result.cancelled)) {
        setError(
          "The active private transfers were cancelled. Completed films were retained; no film was published or syndicated.",
        );
      }
    } catch (reason) {
      const cancelled = reason instanceof DOMException && reason.name === "AbortError";
      setError(
        cancelled
          ? "The active private transfers were cancelled. No film was published or syndicated."
          : reason instanceof Error
            ? reason.message
            : "The upload queue could not start.",
      );
    } finally {
      if (uploadControllerRef.current === uploadController) uploadControllerRef.current = null;
      setWorking(false);
      await loadActiveUploads();
    }
  };

  return (
    <form className="bsPanel bsUploader" id="upload" onSubmit={submit}>
      <div className="bsPanelHead">
        <div>
          <p>PRIVATE MEDIA INTAKE</p>
          <h2>Upload</h2>
        </div>
      </div>
      <MuxUploadStatus key={`${channel.slug}:${working}:${results.length}`} slug={channel.slug} />

      {activeUploads.length > 0 && (
        <div className="bsActiveUploads" role="status">
          <div>
            <b>Unfinished private transfers</b>
            <span>Select the same source file to resume, or cancel the unused reservation.</span>
          </div>
          {activeUploads.map((upload) => (
            <article key={upload.id}>
              <span>
                <b>{upload.title}</b>
                <small>
                  {upload.filename} · {formatBytes(upload.byteSize)}
                </small>
              </span>
              <button
                type="button"
                disabled={working || Boolean(cancellingUpload)}
                onClick={() => void cancelStoredUpload(upload.id)}
              >
                {cancellingUpload === upload.id ? "Cancelling…" : "Cancel transfer"}
              </button>
            </article>
          ))}
        </div>
      )}

      {!canUpload ? (
        <div className="bsEmpty">
          <b>Viewer access is read-only.</b>
          <span>A channel editor, channel administrator or TNGO owner can add original media.</span>
        </div>
      ) : (
        <>
          <label className="bsUploadFormat">
            Upload format
            <select
              value={shortFormUpload ? "story" : "film"}
              disabled={working || inspectingFiles}
              onChange={(event) => setShortFormUpload(event.target.value === "story")}
            >
              <option value="film">Film · 16:9, at least 1920×1080</option>
              <option value="story">Story · 9:16, at least 1080×1920, up to 3 minutes</option>
            </select>
          </label>
          <div className="bsUploaderNotice">
            <b>{shortFormUpload ? "Stories are portrait." : "Films are landscape."}</b>
            <span>
              {shortFormUpload
                ? "Export 9:16, at least 1080×1920, and keep it to 3 minutes. Anything else is refused with the size you exported."
                : "Export 16:9, at least 1920×1080. Anything else is refused with the size you exported."}
            </span>
          </div>
          <label className="bsUploadDrop">
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="video/mp4,video/quicktime,video/webm,video/x-matroska,.mp4,.mov,.webm,.mkv"
              disabled={working || inspectingFiles}
              onChange={(event) => void chooseFiles(event.target.files)}
            />
            <b>
              {inspectingFiles
                ? "Reading local runtimes…"
                : videos.length
                  ? `${videos.length} original film${videos.length === 1 ? "" : "s"} selected`
                  : "Choose original video files"}
            </b>
            <span>
              {videos.length
                ? `${formatBytes(totalBytes)} total · up to 20 per queue`
                : "MP4 · MOV · WEBM · MKV · maximum 20 GiB each"}
            </span>
          </label>

          {videos.length > 0 && (
            <div className="bsUploadQueue">
              {videos.map((video, index) => {
                const state = progress[video.key];
                return (
                  <article key={video.key}>
                    <div>
                      <b>{index + 1}</b>
                      <span>
                        {video.file.name}
                        <small>{formatBytes(video.file.size)}</small>
                      </span>
                    </div>
                    <label>
                      Viewer title
                      <input
                        value={video.title}
                        maxLength={160}
                        required
                        disabled={working}
                        onChange={(event) =>
                          setVideos((current) =>
                            current.map((item) =>
                              item.key === video.key
                                ? { ...item, title: event.target.value }
                                : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Label
                      <input
                        value={video.label}
                        maxLength={160}
                        disabled={working}
                        onChange={(event) =>
                          setVideos((current) =>
                            current.map((item) =>
                              item.key === video.key
                                ? { ...item, label: event.target.value.replace(/[\r\n]/g, " ") }
                                : item,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Runtime (minutes)
                      <input
                        type="number"
                        min="0.02"
                        max="240"
                        step="0.01"
                        required
                        disabled={working}
                        placeholder="Required"
                        value={
                          video.durationSeconds
                            ? Math.round((video.durationSeconds / 60) * 100) / 100
                            : ""
                        }
                        onChange={(event) => {
                          const minutes = Number(event.target.value);
                          setVideos((current) =>
                            current.map((item) =>
                              item.key === video.key
                                ? {
                                    ...item,
                                    durationSeconds:
                                      Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : null,
                                  }
                                : item,
                            ),
                          );
                        }}
                      />
                    </label>
                    <label>
                      Format
                      <select
                        required
                        disabled={working}
                        value={video.orientation ?? ""}
                        onChange={(event) => {
                          const orientation = event.target.value as SelectedVideo["orientation"];
                          setVideos((current) =>
                            current.map((item) =>
                              item.key === video.key ? { ...item, orientation } : item,
                            ),
                          );
                        }}
                      >
                        <option value="">Choose format</option>
                        <option value="landscape">Landscape</option>
                        <option value="portrait">Portrait</option>
                        <option value="square">Square</option>
                      </select>
                    </label>
                    {state && (
                      <div className="bsUploadProgress">
                        <i style={{ width: `${state.percent}%` }} />
                        <span>{state.message}</span>
                      </div>
                    )}
                    {!working && (
                      <button
                        type="button"
                        onClick={() =>
                          setVideos((current) => current.filter((item) => item.key !== video.key))
                        }
                      >
                        Remove
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="bsFormSplit">
            <label>
              Category
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                {categories.map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Topics / products / people
              <input
                value={modelNames}
                onChange={(event) => setModelNames(event.target.value)}
                placeholder="Comma separated"
                maxLength={500}
              />
            </label>
          </div>
          <label>
            Shared synopsis
            <textarea
              value={synopsis}
              onChange={(event) => setSynopsis(event.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="Optional description applied to this queue"
            />
          </label>
          <label>
            Rights owner
            <input
              value={rightsOwner}
              onChange={(event) => setRightsOwner(event.target.value)}
              maxLength={160}
              required
            />
          </label>

          {canDeclareRights ? (
            <div className="bsRightsBox">
              <label>
                Music and audio rights
                <select
                  value={musicRightsStatus}
                  onChange={(event) =>
                    setMusicRightsStatus(event.target.value as typeof musicRightsStatus)
                  }
                >
                  <option value="unconfirmed">Not yet confirmed</option>
                  <option value="none">No third-party music</option>
                  <option value="owned">Owned by rights holder</option>
                  <option value="licensed">Licensed for TNGO distribution</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(event) => setRightsConfirmed(event.target.checked)}
                />
                <span>Written authority covers TNGO hosting, transcoding and streaming.</span>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={publicReleaseConfirmed}
                  onChange={(event) => setPublicReleaseConfirmed(event.target.checked)}
                />
                <span>
                  The rights holder confirms these exact versions may be considered for public
                  release.
                </span>
              </label>
            </div>
          ) : (
            <div className="bsUploaderNotice">
              <b>Rights review remains separate.</b>
              <span>
                Your files are prepared privately in Stream. A channel administrator or TNGO owner
                must record the legal declarations before distribution planning.
              </span>
            </div>
          )}

          <div className="bsUploaderSafety">
            <b>Vetted businesses publish here</b>
            <span>
              Tick the rights box. When playback is ready, Publish now puts the film live. TNGO can
              still take it down. Academy course videos stay on TNGO review. Nothing is syndicated
              automatically.
            </span>
          </div>
          <button
            className="bsUploadStart"
            type="submit"
            disabled={
              working ||
              inspectingFiles ||
              videos.length === 0 ||
              videos.some(
                (video) =>
                  !video.title.trim() ||
                  !video.durationSeconds ||
                  video.durationSeconds > 14_400 ||
                  !video.orientation,
              ) ||
              !rightsOwner.trim()
            }
          >
            {working
              ? "Uploading…"
              : videos.length === 1
                ? "Upload one private film"
                : `Upload ${videos.length} private films`}
          </button>
          {working && (
            <button
              className="bsUploadCancel"
              type="button"
              onClick={() => uploadControllerRef.current?.abort()}
            >
              Cancel active transfers
            </button>
          )}
        </>
      )}

      {selectionNotice && (
        <div className="bsUploaderNotice" role="status">
          <b>Selection note</b>
          <span>{selectionNotice}</span>
        </div>
      )}
      {error && (
        <div className="bsAlert isError" role="alert">
          <b>{error.includes("must be") ? "Wrong shape rejected" : "Upload stopped"}</b>
          <span>{error}</span>
        </div>
      )}
      {results.length > 0 && (
        <div className="bsUploadResults" role="status">
          {results.map((result) => (
            <p
              className={result.ok ? "isSuccess" : "isError"}
              key={`${result.index}:${result.fileName}`}
            >
              <b>
                {result.ok ? "✓" : "!"} {result.fileName}
              </b>
              <span>
                {result.ok
                  ? (result.result.metadataNotice ??
                    "Cloudflare accepted the film. Private encoding continues; Studio may be closed.")
                  : result.error}
              </span>
            </p>
          ))}
        </div>
      )}
    </form>
  );
}
