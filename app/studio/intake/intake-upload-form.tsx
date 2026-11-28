import type { useMediaIntake } from "./use-media-intake";
import { launchManufacturerChannels } from "../../../lib/domain/manufacturer-channels";
import { categories, formatBytes } from "./media-intake-model";
export function IntakeUploadForm({
  beginUpload,
  channelId,
  selectChannel,
  working,
  chooseFile,
  file,
  targetMediaId,
  chooseTarget,
  matchingTargetCandidates,
  rightsOwner,
  setRightsOwner,
  title,
  setTitle,
  synopsis,
  setSynopsis,
  contentCategory,
  setContentCategory,
  modelNames,
  setModelNames,
  selectedChannel,
  commercialDisclosure,
  setCommercialDisclosure,
  musicRightsStatus,
  setMusicRightsStatus,
  rightsConfirmed,
  setRightsConfirmed,
  publicReleaseConfirmed,
  setPublicReleaseConfirmed,
  progress,
  canPause,
  pauseRequested,
  setMessage,
}: Pick<
  ReturnType<typeof useMediaIntake>,
  | "beginUpload"
  | "channelId"
  | "selectChannel"
  | "working"
  | "chooseFile"
  | "file"
  | "targetMediaId"
  | "chooseTarget"
  | "matchingTargetCandidates"
  | "rightsOwner"
  | "setRightsOwner"
  | "title"
  | "setTitle"
  | "synopsis"
  | "setSynopsis"
  | "contentCategory"
  | "setContentCategory"
  | "modelNames"
  | "setModelNames"
  | "selectedChannel"
  | "commercialDisclosure"
  | "setCommercialDisclosure"
  | "musicRightsStatus"
  | "setMusicRightsStatus"
  | "rightsConfirmed"
  | "setRightsConfirmed"
  | "publicReleaseConfirmed"
  | "setPublicReleaseConfirmed"
  | "progress"
  | "canPause"
  | "pauseRequested"
  | "setMessage"
>) {
  return (
    <form className="intakePanel intakeForm" onSubmit={beginUpload}>
      <div className="intakePanelHead">
        <div>
          <p className="intakeKicker">NEW MASTER</p>
          <h2>Video and metadata</h2>
        </div>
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
            aria-pressed={channel.id === channelId}
          >
            <span className={`launchLogo ${channel.logo.surface}`}>
              <img src={channel.logo.compact} alt={channel.logo.alt} />
            </span>
            <span>
              <b>{channel.name}</b>
              <small>{channel.pilotLabel}</small>
            </span>
          </button>
        ))}
      </div>

      <label className="fileDrop">
        <input
          type="file"
          accept="video/mp4,video/quicktime,video/x-m4v,video/webm,video/x-matroska,.mp4,.mov,.m4v,.webm,.mkv"
          onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          disabled={working}
        />
        <b>{file ? file.name : "Choose original video master"}</b>
        <span>{file ? formatBytes(file.size) : "MP4 · MOV · M4V · WEBM · MKV"}</span>
      </label>

      <label>
        Canonical record
        <select
          value={targetMediaId}
          onChange={(event) => chooseTarget(event.target.value)}
          disabled={working || !file}
        >
          <option value="">
            {!file
              ? "Choose the original file first"
              : "Create a new private official-channel film"}
          </option>
          {matchingTargetCandidates.map((candidate) => (
            <option value={candidate.id} key={candidate.id}>
              {candidate.collection} · {candidate.title}
            </option>
          ))}
        </select>
      </label>

      <div className="fieldPair">
        <label>
          Official channel
          <select value={channelId} onChange={(event) => selectChannel(event.target.value)}>
            {launchManufacturerChannels.map((channel) => (
              <option key={channel.id} value={channel.id}>
                {channel.name}
              </option>
            ))}
          </select>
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
      </div>
      <label>
        Viewer title
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={160}
          required
        />
      </label>
      <label>
        Synopsis
        <textarea
          value={synopsis}
          onChange={(event) => setSynopsis(event.target.value)}
          rows={4}
          maxLength={4000}
        />
      </label>
      <div className="fieldPair">
        <label>
          Subject category
          <select
            value={contentCategory}
            onChange={(event) => setContentCategory(event.target.value)}
          >
            {categories.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label>
          Product/models
          <input
            value={modelNames}
            onChange={(event) => setModelNames(event.target.value)}
            placeholder="Model names, separated by commas"
          />
        </label>
      </div>

      <div className="lockedOrigin">
        <span>VIEWER IDENTITY PREVIEW</span>
        <div className="brandIdentity">
          <span className={`brandIdentityLogo ${selectedChannel.logo.surface}`}>
            <img src={selectedChannel.logo.compact} alt={selectedChannel.logo.alt} />
          </span>
          <b>{selectedChannel.name}</b>
          <em>✓ TNGO VERIFIED BRAND</em>
        </div>
        <p>
          The authentic brand mark stays separate from the TNGO Verified Brand badge. The brand name
          and official-channel authorship remain visible on every item.
        </p>
      </div>

      {selectedChannel.relationshipDisclosure && (
        <div className="relationshipDisclosure">
          <span>RELATED-PARTY DISCLOSURE</span>
          <p>{selectedChannel.relationshipDisclosure}</p>
          <small>
            Recorded separately from official-channel authorship and TNGO editorial coverage.
          </small>
        </div>
      )}

      <label>
        Viewer-facing disclosure
        <textarea
          value={commercialDisclosure}
          onChange={(event) => setCommercialDisclosure(event.target.value)}
          rows={3}
          maxLength={2000}
          required
        />
      </label>
      <label>
        Music and audio rights
        <select
          value={musicRightsStatus}
          onChange={(event) => setMusicRightsStatus(event.target.value)}
        >
          <option value="unconfirmed">Not yet confirmed</option>
          <option value="none">No third-party music</option>
          <option value="owned">Owned by rights holder</option>
          <option value="licensed">Licensed for TNGO distribution</option>
        </select>
      </label>

      <label className="checkRow">
        <input
          type="checkbox"
          checked={rightsConfirmed}
          onChange={(event) => setRightsConfirmed(event.target.checked)}
        />
        <span>Written authority covers TNGO hosting, transcoding and streaming.</span>
      </label>
      <label className="checkRow">
        <input
          type="checkbox"
          checked={publicReleaseConfirmed}
          onChange={(event) => setPublicReleaseConfirmed(event.target.checked)}
        />
        <span>The rights holder confirms this version is approved for public release.</span>
      </label>

      {working && (
        <div
          className="uploadProgress"
          role="progressbar"
          aria-label="Master upload progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
        >
          <span style={{ width: `${progress}%` }} />
          <b>{progress.toFixed(0)}%</b>
        </div>
      )}
      <div className="formActions">
        <button type="submit" disabled={!file || !title.trim() || working}>
          {working ? "Uploading verified parts…" : "Start secure upload"}
        </button>
        {working && canPause && (
          <button
            className="pauseButton"
            type="button"
            onClick={() => {
              pauseRequested.current = true;
              setMessage("Pausing after the current verified part…");
            }}
          >
            Pause safely
          </button>
        )}
      </div>
      <p className="intakeFoot">
        Rights selections are written to an immutable declaration. Internal provenance never
        replaces the viewer-facing brand name, official-channel authorship or separate TNGO Verified
        Brand badge.
      </p>
    </form>
  );
}
