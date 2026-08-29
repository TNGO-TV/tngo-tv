"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  launchManufacturerById,
  launchManufacturerChannels,
} from "../../../lib/domain/manufacturer-channels";

type UploadSummary = {
  id: string;
  manufacturerName: string;
  channelName?: string;
  channelVerification?: string;
  title: string;
  contentCategory: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  clientFingerprintSha256: string;
  uploadedBytes: number;
  partSize: number;
  totalParts: number;
  uploadedParts: number | Array<{ partNumber: number }>;
  status: string;
  rightsConfirmed?: number;
  musicRightsStatus?: string;
  processingStatus?: string | null;
  processingProvider?: string | null;
  expiresAt?: string;
  createdAt?: string;
};

type UploadDetail = UploadSummary & {
  uploadedParts: Array<{ partNumber: number; byteSize: number; sha256: string }>;
};

const categories = [
  ["product_overview", "Product overview"],
  ["setup", "Setup and familiarisation"],
  ["cleaning", "Cleaning"],
  ["maintenance", "Maintenance"],
  ["safety_101", "Firearms 101 / Safety"],
  ["promotion", "Promotion"],
  ["event", "Event"],
  ["behind_the_scenes", "Behind the scenes"],
];

function display(value: string) {
  return value.replaceAll("_", " ");
}

function formatBytes(value: number) {
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GiB`;
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MiB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${value} bytes`;
}

function inferredMimeType(file: File) {
  if (file.type) return file.type;
  const extension = file.name.toLowerCase().split(".").pop();
  if (extension === "mov") return "video/quicktime";
  if (extension === "m4v") return "video/x-m4v";
  if (extension === "webm") return "video/webm";
  if (extension === "mkv") return "video/x-matroska";
  return "video/mp4";
}

async function errorMessage(response: Response, fallback: string) {
  try {
    const payload = (await response.json()) as { error?: string; message?: string };
    return { code: payload.error ?? "", message: payload.message ?? fallback };
  } catch {
    return { code: "", message: fallback };
  }
}

async function fileResumeFingerprint(file: File) {
  const sampleSize = Math.min(1024 * 1024, file.size);
  const offsets = Array.from(
    new Set([
      0,
      Math.max(0, Math.floor((file.size - sampleSize) / 2)),
      Math.max(0, file.size - sampleSize),
    ]),
  );
  const chunks = await Promise.all(
    offsets.map(async (offset) =>
      new Uint8Array(await file.slice(offset, offset + sampleSize).arrayBuffer())),
  );
  const metadata = new TextEncoder().encode(`${file.size}:${offsets.join(",")}:`);
  const sample = new Uint8Array(
    metadata.byteLength + chunks.reduce((total, chunk) => total + chunk.byteLength, 0),
  );
  sample.set(metadata, 0);
  let cursor = metadata.byteLength;
  for (const chunk of chunks) {
    sample.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", sample));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function requestFingerprint(payload: string) {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload)),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export default function MediaIntakePage() {
  const pauseRequested = useRef(false);
  const [uploads, setUploads] = useState<UploadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [activeUploadId, setActiveUploadId] = useState("");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [channelId, setChannelId] = useState<string>(launchManufacturerChannels[0].id);
  const [title, setTitle] = useState("");
  const [synopsis, setSynopsis] = useState("");
  const [contentCategory, setContentCategory] = useState("product_overview");
  const [modelNames, setModelNames] = useState("");
  const [rightsOwner, setRightsOwner] = useState<string>(launchManufacturerChannels[0].name);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [musicRightsStatus, setMusicRightsStatus] = useState("unconfirmed");
  const [publicReleaseConfirmed, setPublicReleaseConfirmed] = useState(false);
  const [commercialDisclosure, setCommercialDisclosure] = useState<string>(
    launchManufacturerChannels[0].defaultDisclosure,
  );

  const selectedChannel =
    launchManufacturerById(channelId) ?? launchManufacturerChannels[0];

  const selectChannel = (nextChannelId: string) => {
    const next = launchManufacturerById(nextChannelId);
    if (!next) return;
    setChannelId(next.id);
    setRightsOwner(next.name);
    setCommercialDisclosure(next.defaultDisclosure);
    setRightsConfirmed(false);
    setPublicReleaseConfirmed(false);
    setMusicRightsStatus("unconfirmed");
  };

  const loadUploads = useCallback(async () => {
    const response = await fetch("/api/studio/media-uploads", { cache: "no-store" });
    if (!response.ok) {
      throw new Error((await errorMessage(response, "Media intake could not be loaded.")).message);
    }
    const payload = (await response.json()) as { uploads: UploadSummary[] };
    setUploads(payload.uploads);
  }, []);

  useEffect(() => {
    // The state update occurs after the request resolves, not synchronously in the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadUploads()
      .catch((reason: unknown) =>
        setError(reason instanceof Error ? reason.message : "Media intake could not be loaded."),
      )
      .finally(() => setLoading(false));
  }, [loadUploads]);

  const uploadPart = async (
    upload: UploadDetail,
    selectedFile: File,
    partNumber: number,
  ) => {
    const start = (partNumber - 1) * upload.partSize;
    const end = Math.min(start + upload.partSize, selectedFile.size);
    const chunk = selectedFile.slice(start, end);
    let lastError = "The upload part failed.";

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/parts/${partNumber}`,
        {
          method: "PUT",
          headers: { "content-type": "application/octet-stream" },
          body: chunk,
        },
      );
      if (response.ok) return;
      const problem = await errorMessage(response, lastError);
      lastError = problem.message;
      const retryable =
        response.status === 429 ||
        response.status >= 500 ||
        problem.code === "UPLOAD_PART_BUSY";
      if (!retryable) break;
      await new Promise((resolve) =>
        window.setTimeout(resolve, 600 * 2 ** attempt + Math.floor(Math.random() * 250)),
      );
    }
    throw new Error(lastError);
  };

  const continueUpload = async (summary: UploadSummary, selectedFile: File) => {
    if (selectedFile.size !== Number(summary.byteSize)) {
      throw new Error("Select the same original master: its file size does not match this session.");
    }
    setWorking(true);
    setActiveUploadId(summary.id);
    setError("");
    setMessage(`Checking accepted parts for ${summary.title}…`);
    pauseRequested.current = false;

    try {
      const detailResponse = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(summary.id)}`,
        { cache: "no-store" },
      );
      if (!detailResponse.ok) {
        throw new Error(
          (await errorMessage(detailResponse, "The upload session could not be opened.")).message,
        );
      }
      const detailPayload = (await detailResponse.json()) as { upload: UploadDetail };
      const upload = detailPayload.upload;
      const selectedFingerprint = await fileResumeFingerprint(selectedFile);
      if (selectedFingerprint !== upload.clientFingerprintSha256) {
        throw new Error(
          "Select the same original master: its resume fingerprint does not match this session.",
        );
      }
      const accepted = new Set(upload.uploadedParts.map((part) => Number(part.partNumber)));
      let acceptedBytes = upload.uploadedParts.reduce(
        (total, part) => total + Number(part.byteSize),
        0,
      );
      setProgress(Math.min(100, acceptedBytes / upload.byteSize * 100));

      for (let partNumber = 1; partNumber <= upload.totalParts; partNumber += 1) {
        if (accepted.has(partNumber)) continue;
        if (pauseRequested.current) {
          setMessage("Upload paused safely. Reselect the same file when you are ready to continue.");
          return "paused" as const;
        }
        setMessage(`Uploading part ${partNumber} of ${upload.totalParts}…`);
        await uploadPart(upload, selectedFile, partNumber);
        acceptedBytes += Math.min(
          upload.partSize,
          upload.byteSize - (partNumber - 1) * upload.partSize,
        );
        setProgress(Math.min(100, acceptedBytes / upload.byteSize * 100));
      }

      setMessage("Verifying the complete object and creating the processing record…");
      const completeResponse = await fetch(
        `/api/studio/media-uploads/${encodeURIComponent(upload.id)}/complete`,
        { method: "POST" },
      );
      if (!completeResponse.ok) {
        throw new Error(
          (await errorMessage(completeResponse, "The media master could not be completed.")).message,
        );
      }
      const complete = (await completeResponse.json()) as {
        upload: { processingStatus: string };
      };
      setProgress(100);
      setMessage(
        complete.upload.processingStatus === "blocked_rights"
          ? "Master archived. Processing is correctly blocked until rights are complete."
          : "Master archived. The adaptive package is awaiting a production provider connection.",
      );
      await loadUploads();
      return "completed" as const;
    } finally {
      setWorking(false);
      setActiveUploadId("");
    }
  };

  const beginUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file) return;
    setWorking(true);
    setError("");
    setMessage("Creating a private resumable upload session…");
    try {
      const clientFingerprintSha256 = await fileResumeFingerprint(file);
      const requestBody = JSON.stringify({
        channelId,
        title,
        synopsis,
        contentCategory,
        modelNames: modelNames.split(","),
        language: "en",
        rightsOwner,
        rightsConfirmed,
        musicRightsStatus,
        publicReleaseConfirmed,
        territory: "worldwide",
        commercialDisclosure,
        filename: file.name,
        mimeType: inferredMimeType(file),
        byteSize: file.size,
        clientFingerprintSha256,
      });
      const requestSha256 = await requestFingerprint(requestBody);
      const idempotencyStorageKey = `tngo:intake:create:${requestSha256}`;
      let idempotencyKey = "";
      try {
        idempotencyKey = window.localStorage.getItem(idempotencyStorageKey) ?? "";
        if (!idempotencyKey) {
          idempotencyKey = crypto.randomUUID();
          window.localStorage.setItem(idempotencyStorageKey, idempotencyKey);
        }
      } catch {
        idempotencyKey = crypto.randomUUID();
      }
      const response = await fetch("/api/studio/media-uploads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": idempotencyKey,
        },
        body: requestBody,
      });
      if (!response.ok) {
        throw new Error((await errorMessage(response, "The upload could not start.")).message);
      }
      const payload = (await response.json()) as { upload: UploadSummary };
      try {
        window.localStorage.removeItem(idempotencyStorageKey);
      } catch {
        // Storage can be unavailable in hardened browser modes; upload creation is unaffected.
      }
      setUploads((current) => [payload.upload, ...current]);
      const result = await continueUpload(payload.upload, file);
      if (result === "completed") {
        setTitle("");
        setSynopsis("");
        setModelNames("");
        setFile(null);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The media upload failed.");
    } finally {
      setWorking(false);
    }
  };

  const resumeFromRow = async (upload: UploadSummary, selectedFile: File) => {
    try {
      await continueUpload(upload, selectedFile);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The media upload could not resume.");
    }
  };

  const abortUpload = async (upload: UploadSummary) => {
    if (!window.confirm(`Cancel the unfinished upload for “${upload.title}”?`)) return;
    setError("");
    const response = await fetch(`/api/studio/media-uploads/${encodeURIComponent(upload.id)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      setError((await errorMessage(response, "The upload could not be cancelled.")).message);
      return;
    }
    setMessage(`${upload.title} was cancelled. Its incomplete R2 parts were discarded.`);
    await loadUploads();
  };

  return (
    <main className="intakeShell">
      <aside className="intakeRail">
        <Link className="studioBrand" href="/" aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>STUDIO</span>
        </Link>
        <nav className="intakeNav" aria-label="Studio navigation">
          <Link href="/studio">Control room</Link>
          <Link className="current" href="/studio/intake">Media intake</Link>
          <Link href="/tv">Living-room test</Link>
        </nav>
        <div className="intakeRailNote">
          <b>OWNER-ASSISTED INTAKE</b>
          <span>Brand access remains closed until official-channel identity is verified.</span>
        </div>
      </aside>

      <div className="intakeMain">
        <header className="intakeHeader">
          <div>
            <p>OWNED MEDIA PLANE · CHECKPOINT 02</p>
            <h1>Manufacturer Intake</h1>
          </div>
          <Link href="/studio">Return to control room</Link>
        </header>

        {error && <div className="intakeAlert error" role="alert">{error}</div>}
        {message && <div className="intakeAlert success" role="status">{message}</div>}

        <section className="intakeLead">
          <div>
            <p className="intakeKicker">POF USA · HARDY RIFLES · ARCHON FIREARMS · GRAYBOE RIFLE STOCKS</p>
            <h2>Original files in.<br />Owned archive first.</h2>
          </div>
          <div className="intakePrinciples">
            <article><b>01</b><span>Original MP4, MOV, M4V, WebM or MKV masters—never social-media downloads.</span></article>
            <article><b>02</b><span>Uploads resume in 8 MiB verified parts and remain private inside TNGO&apos;s R2 archive.</span></article>
            <article><b>03</b><span>Upload, processing and publication are separate approval tracks.</span></article>
          </div>
        </section>

        <section className="intakeGrid">
          <form className="intakePanel intakeForm" onSubmit={beginUpload}>
            <div className="intakePanelHead">
              <div><p className="intakeKicker">NEW MASTER</p><h2>Video and metadata</h2></div>
              <span>Maximum 20 GiB</span>
            </div>

            <div className="launchChannels" aria-label="Launch manufacturer channel">
              {launchManufacturerChannels.map((channel) => (
                <button
                  className={channel.id === channelId ? "selected" : ""}
                  type="button"
                  key={channel.id}
                  onClick={() => selectChannel(channel.id)}
                  disabled={working}
                >
                  <span className={`launchLogo ${channel.logo.surface}`}><img src={channel.logo.compact} alt={channel.logo.alt} /></span>
                  <span><b>{channel.name}</b><small>{channel.pilotLabel}</small></span>
                </button>
              ))}
            </div>

            <label className="fileDrop">
              <input
                type="file"
                accept="video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska,.mp4,.mov,.m4v,.webm,.mkv"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                disabled={working}
              />
              <b>{file ? file.name : "Choose original video master"}</b>
              <span>{file ? formatBytes(file.size) : "MP4 · MOV · M4V · WEBM · MKV"}</span>
            </label>

            <div className="fieldPair">
              <label>Official channel<select value={channelId} onChange={(event) => selectChannel(event.target.value)}>{launchManufacturerChannels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select></label>
              <label>Rights owner<input value={rightsOwner} onChange={(event) => setRightsOwner(event.target.value)} maxLength={160} required /></label>
            </div>
            <label>Viewer title<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required /></label>
            <label>Synopsis<textarea value={synopsis} onChange={(event) => setSynopsis(event.target.value)} rows={4} maxLength={4000} /></label>
            <div className="fieldPair">
              <label>Subject category<select value={contentCategory} onChange={(event) => setContentCategory(event.target.value)}>{categories.map(([value, text]) => <option key={value} value={value}>{text}</option>)}</select></label>
              <label>Product/models<input value={modelNames} onChange={(event) => setModelNames(event.target.value)} placeholder="Model names, separated by commas" /></label>
            </div>

            <div className="lockedOrigin">
              <span>VIEWER IDENTITY PREVIEW</span>
              <div className="brandIdentity"><span className={`brandIdentityLogo ${selectedChannel.logo.surface}`}><img src={selectedChannel.logo.compact} alt={selectedChannel.logo.alt} /></span><b>{selectedChannel.name}</b><em>✓ TNGO VERIFIED BRAND</em></div>
              <p>The authentic brand mark stays separate from the TNGO Verified Brand badge. The brand name and official-channel authorship remain visible on every item.</p>
            </div>

            {selectedChannel.relationshipDisclosure && (
              <div className="relationshipDisclosure">
                <span>RELATED-PARTY DISCLOSURE</span>
                <p>{selectedChannel.relationshipDisclosure}</p>
                <small>Recorded separately from official-channel authorship and TNGO editorial coverage.</small>
              </div>
            )}

            <label>Viewer-facing disclosure<textarea value={commercialDisclosure} onChange={(event) => setCommercialDisclosure(event.target.value)} rows={3} maxLength={2000} required /></label>
            <label>Music and audio rights<select value={musicRightsStatus} onChange={(event) => setMusicRightsStatus(event.target.value)}><option value="unconfirmed">Not yet confirmed</option><option value="none">No third-party music</option><option value="owned">Owned by rights holder</option><option value="licensed">Licensed for TNGO distribution</option></select></label>

            <label className="checkRow"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} /><span>Written authority covers TNGO hosting, transcoding and streaming.</span></label>
            <label className="checkRow"><input type="checkbox" checked={publicReleaseConfirmed} onChange={(event) => setPublicReleaseConfirmed(event.target.checked)} /><span>The rights holder confirms this version is approved for public release.</span></label>

            {working && <div className="uploadProgress"><span style={{ width: `${progress}%` }} /><b>{progress.toFixed(0)}%</b></div>}
            <div className="formActions">
              <button type="submit" disabled={!file || !title.trim() || working}>{working ? "Uploading verified parts…" : "Start secure upload"}</button>
              {working && <button className="pauseButton" type="button" onClick={() => { pauseRequested.current = true; setMessage("Pausing after the current verified part…"); }}>Pause safely</button>}
            </div>
            <p className="intakeFoot">Rights selections are written to an immutable declaration. Internal provenance never replaces the viewer-facing brand name, official-channel authorship or separate TNGO Verified Brand badge.</p>
          </form>

          <div className="intakePanel queuePanel">
            <div className="intakePanelHead">
              <div><p className="intakeKicker">DURABLE QUEUE</p><h2>Master archive</h2></div>
              <span>{loading ? "—" : uploads.length} records</span>
            </div>
            {uploads.length ? (
              <div className="uploadQueue">
                {uploads.map((upload) => {
                  const uploadedPartCount = Array.isArray(upload.uploadedParts)
                    ? upload.uploadedParts.length
                    : Number(upload.uploadedParts ?? 0);
                  const percent = Math.min(100, Number(upload.uploadedBytes) / Math.max(1, Number(upload.byteSize)) * 100);
                  const resumable = new Set(["initiated", "uploading", "completing"]).has(upload.status);
                  return (
                    <article key={upload.id} className={activeUploadId === upload.id ? "active" : ""}>
                      <div className="queueTop"><span>{upload.manufacturerName} · {upload.channelVerification === "verified" ? "✓ verified brand" : "verification pending"}</span><i className={upload.status}>{display(upload.status)}</i></div>
                      <h3>{upload.title}</h3>
                      <p>{display(upload.contentCategory)} · {formatBytes(Number(upload.byteSize))}</p>
                      <div className="queueProgress"><i style={{ width: `${percent}%` }} /></div>
                      <small>{uploadedPartCount} / {upload.totalParts} verified parts</small>
                      {upload.processingStatus && <div className="processingState"><b>PROCESSING</b><span>{display(upload.processingStatus)}</span></div>}
                      {resumable && (
                        <div className="queueActions">
                          <label>Resume with original<input type="file" accept="video/*,.mkv" disabled={working} onChange={(event) => { const selected = event.target.files?.[0]; if (selected) void resumeFromRow(upload, selected); }} /></label>
                          <button type="button" disabled={working} onClick={() => void abortUpload(upload)}>Cancel</button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="queueEmpty"><b>No official-channel masters yet.</b><span>The first verified POF, Hardy, Archon or Grayboe upload will appear here and survive an interrupted browser session.</span></div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
