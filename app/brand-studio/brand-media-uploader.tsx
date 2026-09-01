"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import {
  titleFromVideoFilename,
  uploadPrivateMediaQueue,
  type QueueUploadResult,
  type UploadProgress,
} from "../../lib/client/media-upload-pipeline";

type StoredChannelRole = "owner" | "brand_admin" | "brand_editor" | "brand_viewer";

type SelectedVideo = {
  key: string;
  file: File;
  title: string;
};

type Props = {
  channel: { id: string; name: string; role: StoredChannelRole };
  disclosure: string;
  isOwner: boolean;
  onComplete: () => Promise<void> | void;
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

export default function ChannelMediaUploader({ channel, disclosure, isOwner, onComplete }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [videos, setVideos] = useState<SelectedVideo[]>([]);
  const [category, setCategory] = useState("product_overview");
  const [synopsis, setSynopsis] = useState("");
  const [modelNames, setModelNames] = useState("");
  const [rightsOwner, setRightsOwner] = useState(channel.name);
  const [musicRightsStatus, setMusicRightsStatus] = useState<"unconfirmed" | "none" | "owned" | "licensed">("unconfirmed");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(false);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState<Record<string, UploadProgress>>({});
  const [results, setResults] = useState<QueueUploadResult[]>([]);
  const [error, setError] = useState("");

  const canUpload = channel.role !== "brand_viewer";
  const canDeclareRights = channel.role === "owner" || channel.role === "brand_admin";
  const totalBytes = useMemo(
    () => videos.reduce((total, video) => total + video.file.size, 0),
    [videos],
  );

  const chooseFiles = (files: FileList | null) => {
    const selected = Array.from(files ?? []).slice(0, 20);
    setVideos(
      selected.map((file, index) => ({
        key: `${file.name}:${file.size}:${file.lastModified}:${index}`,
        file,
        title: titleFromVideoFilename(file.name),
      })),
    );
    setResults([]);
    setProgress({});
    setError("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canUpload || videos.length === 0) return;
    setWorking(true);
    setError("");
    setResults([]);
    try {
      const queue = videos.map((video) => ({
        file: video.file,
        metadata: {
          channelId: channel.id,
          title: video.title,
          synopsis,
          contentCategory: category,
          modelNames: modelNames.split(",").map((value) => value.trim()).filter(Boolean),
          rightsOwner,
          rightsConfirmed: canDeclareRights && rightsConfirmed,
          musicRightsStatus: canDeclareRights ? musicRightsStatus : "unconfirmed" as const,
          publicReleaseConfirmed: canDeclareRights && publicReleaseConfirmed,
          commercialDisclosure: disclosure,
          processPrivately: isOwner,
        },
      }));
      const uploaded = await uploadPrivateMediaQueue(queue, {
        storage: window.localStorage,
        onFileProgress: (index, value) => {
          const key = videos[index]?.key;
          if (key) setProgress((current) => ({ ...current, [key]: value }));
        },
      });
      setResults(uploaded);
      if (uploaded.some((result) => result.ok)) await onComplete();
      if (uploaded.every((result) => result.ok)) {
        setVideos([]);
        if (inputRef.current) inputRef.current.value = "";
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The upload queue could not start.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <form className="bsPanel bsUploader" id="upload" onSubmit={submit}>
      <div className="bsPanelHead">
        <div><p>PRIVATE MEDIA INTAKE</p><h2>Upload one film—or a complete batch.</h2></div>
        <span>R2 archive · Stream ready</span>
      </div>
      <p className="bsUploaderIntro">
        Every selected original enters the same resumable TNGO pipeline. Uploading never publishes,
        schedules or syndicates the film.
      </p>

      {!canUpload ? (
        <div className="bsEmpty"><b>Viewer access is read-only.</b><span>A channel editor, channel administrator or TNGO owner can add original media.</span></div>
      ) : (
        <>
          <label className="bsUploadDrop">
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska,.mp4,.mov,.m4v,.webm,.mkv"
              disabled={working}
              onChange={(event) => chooseFiles(event.target.files)}
            />
            <b>{videos.length ? `${videos.length} original film${videos.length === 1 ? "" : "s"} selected` : "Choose original video files"}</b>
            <span>{videos.length ? `${formatBytes(totalBytes)} total · up to 20 per queue` : "MP4 · MOV · M4V · WEBM · MKV · maximum 20 GiB each"}</span>
          </label>

          {videos.length > 0 && (
            <div className="bsUploadQueue">
              {videos.map((video, index) => {
                const state = progress[video.key];
                return (
                  <article key={video.key}>
                    <div><b>{index + 1}</b><span>{video.file.name}<small>{formatBytes(video.file.size)}</small></span></div>
                    <label>Viewer title<input value={video.title} maxLength={160} required disabled={working} onChange={(event) => setVideos((current) => current.map((item) => item.key === video.key ? { ...item, title: event.target.value } : item))} /></label>
                    {state && <div className="bsUploadProgress"><i style={{ width: `${state.percent}%` }} /><span>{state.message}</span></div>}
                    {!working && <button type="button" onClick={() => setVideos((current) => current.filter((item) => item.key !== video.key))}>Remove</button>}
                  </article>
                );
              })}
            </div>
          )}

          <div className="bsFormSplit">
            <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label>Topics / products / people<input value={modelNames} onChange={(event) => setModelNames(event.target.value)} placeholder="Comma separated" maxLength={500} /></label>
          </div>
          <label>Shared synopsis<textarea value={synopsis} onChange={(event) => setSynopsis(event.target.value)} rows={3} maxLength={4000} placeholder="Optional description applied to this queue" /></label>
          <label>Rights owner<input value={rightsOwner} onChange={(event) => setRightsOwner(event.target.value)} maxLength={160} required /></label>

          {canDeclareRights ? (
            <div className="bsRightsBox">
              <label>Music and audio rights<select value={musicRightsStatus} onChange={(event) => setMusicRightsStatus(event.target.value as typeof musicRightsStatus)}><option value="unconfirmed">Not yet confirmed</option><option value="none">No third-party music</option><option value="owned">Owned by rights holder</option><option value="licensed">Licensed for TNGO distribution</option></select></label>
              <label><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>Written authority covers TNGO hosting, transcoding and streaming.</span></label>
              <label><input type="checkbox" checked={publicReleaseConfirmed} onChange={(event) => setPublicReleaseConfirmed(event.target.checked)} /><span>The rights holder confirms these exact versions may be considered for public release.</span></label>
            </div>
          ) : (
            <div className="bsUploaderNotice"><b>Rights review remains separate.</b><span>Your files will archive privately. A channel administrator or TNGO owner must record the legal declarations before Stream processing.</span></div>
          )}

          <div className="bsUploaderSafety"><b>No automatic publication</b><span>{isOwner ? "After validation, TNGO starts private Stream processing. Public release still requires a separate owner decision." : "The completed archive enters TNGO Operations review. No external platform receives it."}</span></div>
          <button className="bsUploadStart" type="submit" disabled={working || videos.length === 0 || videos.some((video) => !video.title.trim()) || !rightsOwner.trim()}>{working ? "Running secure upload queue…" : videos.length === 1 ? "Upload one private film" : `Upload ${videos.length} private films`}</button>
        </>
      )}

      {error && <div className="bsAlert isError" role="alert"><b>Upload stopped</b><span>{error}</span></div>}
      {results.length > 0 && (
        <div className="bsUploadResults" role="status">
          {results.map((result) => <p className={result.ok ? "isSuccess" : "isError"} key={result.fileName}><b>{result.ok ? "✓" : "!"} {result.fileName}</b><span>{result.ok ? result.result.status === "processing_private" ? "Private Stream processing started; nothing published." : result.result.status === "archived_private" ? "Archived privately for TNGO processing review." : "Archived privately for rights review." : result.error}</span></p>)}
        </div>
      )}
    </form>
  );
}
