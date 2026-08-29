"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type MediaItem = {
  id: string;
  title: string;
  description: string;
  mediaKind: "video" | "image";
  mimeType: string;
  byteSize: number | null;
  width: number | null;
  height: number | null;
  rotationDegrees: number;
  orientation: "portrait" | "landscape" | "square" | "unknown";
  durationMs: number | null;
  collection: string;
  localPreviewPath: string | null;
  cardArtworkPath: string | null;
  channelSection: string | null;
  artworkDisclosure: string | null;
  playbackStatus: "private_preview_ready" | "awaiting_private_archive";
  previewPlaybackPath: string | null;
  releaseStatus: "draft_only";
  automaticPublish: false;
  automaticSyndication: false;
};

type LibraryResponse = {
  channel: { name: string; disclosure: string };
  counts: {
    videos: number;
    playableVideos: number;
    pendingVideos: number;
    images: number;
    rejectedTypeMismatches: number;
    sourceRecords: number;
    videoSourceRecords: number;
    aliases: number;
  };
  items: MediaItem[];
};

export function OfficialMediaLibrary({
  slug,
  brandName,
  disclosure,
}: {
  slug: string;
  brandName: string;
  disclosure: string;
}) {
  const [library, setLibrary] = useState<LibraryResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [activeVideo, setActiveVideo] = useState<{ item: MediaItem; artwork: string | null } | null>(null);
  const [playerPlaying, setPlayerPlaying] = useState(false);
  const [playerCurrentTime, setPlayerCurrentTime] = useState(0);
  const [playerDuration, setPlayerDuration] = useState(0);
  const [playerMuted, setPlayerMuted] = useState(false);
  const [playerError, setPlayerError] = useState(false);
  const playerRef = useRef<HTMLVideoElement | null>(null);
  const playerStageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/channels/${encodeURIComponent(slug)}/official-media`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("official media unavailable");
        return response.json() as Promise<LibraryResponse>;
      })
      .then((result) => active && setLibrary(result))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [slug]);

  useEffect(() => {
    if (!library || !window.location.hash) return;
    const targetId = decodeURIComponent(window.location.hash.slice(1));
    const target = document.getElementById(targetId);
    if (!target) return;
    const frame = window.requestAnimationFrame(() => target.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [library]);

  useEffect(() => {
    if (!activeVideo) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveVideo(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [activeVideo]);

  function openVideo(item: MediaItem, artwork: string | null) {
    if (!isPlaybackReady(item)) return;
    setPlayerPlaying(false);
    setPlayerCurrentTime(0);
    setPlayerDuration(0);
    setPlayerMuted(false);
    setPlayerError(false);
    setActiveVideo({ item, artwork });
  }

  async function togglePlayback() {
    const video = playerRef.current;
    if (!video) return;
    if (video.paused) {
      try {
        await video.play();
        setPlayerPlaying(true);
      } catch {
        setPlayerPlaying(false);
      }
    } else {
      video.pause();
      setPlayerPlaying(false);
    }
  }

  function seekPlayback(value: number) {
    const video = playerRef.current;
    if (!video || !Number.isFinite(value)) return;
    video.currentTime = value;
    setPlayerCurrentTime(value);
  }

  function toggleMute() {
    const video = playerRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setPlayerMuted(nextMuted);
  }

  async function enterFullscreen() {
    if (!playerStageRef.current?.requestFullscreen) return;
    await playerStageRef.current.requestFullscreen();
  }

  const videos = useMemo(() => library?.items.filter((item) => item.mediaKind === "video") ?? [], [library]);
  const images = useMemo(() => library?.items.filter((item) => item.mediaKind === "image") ?? [], [library]);
  const videoSections = useMemo(() => {
    const sections = new Map<string, MediaItem[]>();
    for (const item of videos) {
      const section = item.channelSection || item.collection || "Official films";
      sections.set(section, [...(sections.get(section) ?? []), item]);
    }
    const entries = [...sections.entries()];
    const preferredOrder = slug === "hardy-rifles"
      ? ["Meet the line up", "How it’s made", "Class Hardy"]
      : slug === "archon-firearms"
        ? ["Archon in motion", "Control", "Versatility"]
        : [];
    return entries.sort(([left], [right]) => sectionRank(left, preferredOrder) - sectionRank(right, preferredOrder));
  }, [slug, videos]);

  return (
    <section className="officialLibrary" aria-labelledby={`${slug}-library-heading`}>
      <div className="officialLibraryHead">
        <div>
          <p>THE OFFICIAL CHANNEL</p>
          <h2 id={`${slug}-library-heading`}>Films worth watching. Stories worth keeping.</h2>
        </div>
        <div className="officialLibraryCount" aria-label="Official channel media totals">
          <strong>{library?.counts.playableVideos ?? "—"}</strong><span>Playable now</span>
          <strong>{library?.counts.pendingVideos ?? "—"}</strong><span>Preparing</span>
          <strong>{library?.counts.images ?? "—"}</strong><span>Photographs</span>
        </div>
      </div>

      {!library && !failed && <p className="officialLibraryState">Loading the private official channel…</p>}
      {failed && <p className="officialLibraryState error">The private media library is unavailable. No unverified fallback has been shown.</p>}

      {videoSections.map(([section, items], sectionIndex) => (
        <section className="officialFilmSection" id={sectionId(section)} key={section}>
          <header className="officialFilmSectionHead">
            <div><span>{String(sectionIndex + 1).padStart(2, "0")}</span><h2>{section}</h2></div>
            <p>{items.filter(isPlaybackReady).length} ready · {items.length} {items.length === 1 ? "film" : "films"} catalogued · {disclosure}</p>
          </header>
          <div className="officialVideoGrid">
            {items.map((item, index) => {
              const fallbackArtwork = images[(index + sectionIndex) % Math.max(images.length, 1)]?.localPreviewPath;
              const artwork = item.cardArtworkPath ?? fallbackArtwork;
              const playbackReady = isPlaybackReady(item);
              const visual = (
                <>
                  {artwork ? <img src={artwork} alt="" /> : <span className="officialArtworkPending">Official channel artwork pending</span>}
                  <span className="officialMediaType film">Film</span>
                  <span className="officialArtworkLabel">{item.artworkDisclosure ?? "Brand-supplied channel artwork"}</span>
                  {item.orientation !== "unknown" && <small>{item.orientation.toUpperCase()} VIDEO</small>}
                  {playbackReady
                    ? <span className="officialPlayCue" aria-hidden="true"><i>▶</i><em>TNGO Play</em></span>
                    : <span className="officialPendingCue" aria-hidden="true"><i>◷</i><em>Preview being prepared</em></span>}
                </>
              );
              return (
                <article className={`${index === 0 && items.length >= 3 && items.length % 2 === 1 ? "officialFilmFeatured " : ""}${playbackReady ? "officialFilmReady" : "officialFilmPending"}`} key={item.id}>
                  {playbackReady ? (
                    <button
                      className="officialMediaVisual"
                      type="button"
                      onClick={() => openVideo(item, artwork ?? null)}
                      aria-label={`Play ${cleanTitle(item.title)} in the TNGO player`}
                    >
                      {visual}
                    </button>
                  ) : (
                    <div className="officialMediaVisual officialMediaVisualPending" aria-label={`${cleanTitle(item.title)} is a video; its private preview is being prepared`}>
                      {visual}
                    </div>
                  )}
                  <div className="officialMediaBody">
                    <span>FILM {String(index + 1).padStart(2, "0")} · {item.collection}</span>
                    <h3>{cleanTitle(item.title)}</h3>
                    <p>{disclosure}</p>
                    <small className={`officialPlaybackState ${playbackReady ? "ready" : "pending"}`}>{playbackReady ? "Playable in TNGO now" : "Private preview being prepared"}</small>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      {library && (
        <div className="officialLibraryStatus">
          <p><b>Private channel status.</b> {library.counts.playableVideos} {library.counts.playableVideos === 1 ? "preview is" : "previews are"} ready in the TNGO player; {library.counts.pendingVideos} {library.counts.pendingVideos === 1 ? "master is" : "masters are"} visibly marked as being prepared. Every film remains a draft. Nothing is automatically published or syndicated.</p>
          <details>
            <summary>Owner provenance note</summary>
            <p>{library.counts.videoSourceRecords} supplied video source records are retained. {library.counts.aliases} possible aliases remain preserved until private R2 hashing can confirm whether their bytes are duplicates.</p>
          </details>
        </div>
      )}

      {images.length > 0 && (
        <section className="officialStillSection">
          <div className="officialStillIntro">
            <p>SELECTED OFFICIAL MEDIA</p>
            <h2>Made to stop the scroll.</h2>
            <span>Authentic photography supplied by {brandName}, selected for this channel.</span>
          </div>
          <div className="officialStillGrid">
            {images.map((item, index) => (
              <article className={index === 0 ? "officialStillLead" : ""} key={item.id}>
                <div className="officialStillVisual">
                  {item.localPreviewPath && <img src={item.localPreviewPath} alt={`${brandName}: ${item.description || cleanTitle(item.title)}`} />}
                  <small className="officialMediaType photo">Photo</small>
                  <span>{item.description || cleanTitle(item.title)}</span>
                </div>
                <p>{disclosure}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {activeVideo && (
        <div
          className="officialPlayerScrim"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setActiveVideo(null);
          }}
        >
          <section
            className="officialPlayer"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${activeVideo.item.id}-player-title`}
            aria-describedby={`${activeVideo.item.id}-player-status`}
          >
            <header className="officialPlayerHead">
              <div><b>TNGO PLAYER</b><span>Private official channel</span></div>
              <button type="button" onClick={() => setActiveVideo(null)} aria-label="Close TNGO player" autoFocus>Close <i>×</i></button>
            </header>
            <div ref={playerStageRef} className={`officialPlayerStage ${playerError ? "error" : "ready"}`}>
              {!playerError ? (
                <>
                  <video
                    ref={playerRef}
                    src={activeVideo.item.previewPlaybackPath ?? undefined}
                    poster={activeVideo.artwork ?? undefined}
                    muted={playerMuted}
                    onLoadedMetadata={(event) => setPlayerDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
                    onTimeUpdate={(event) => setPlayerCurrentTime(event.currentTarget.currentTime)}
                    onPlay={() => setPlayerPlaying(true)}
                    onPause={() => setPlayerPlaying(false)}
                    onEnded={() => setPlayerPlaying(false)}
                    onError={() => {
                      setPlayerPlaying(false);
                      setPlayerError(true);
                    }}
                    playsInline
                    preload="metadata"
                  >
                    Your browser does not support private TNGO video playback.
                  </video>
                  <div className="officialPlayerControls" aria-label="TNGO player controls">
                    <button type="button" onClick={togglePlayback} aria-label={playerPlaying ? "Pause film" : "Play film"}>
                      <i>{playerPlaying ? "Ⅱ" : "▶"}</i>
                    </button>
                    <time>{formatTime(playerCurrentTime)} / {formatTime(playerDuration)}</time>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(playerDuration, 0)}
                      step={0.1}
                      value={Math.min(playerCurrentTime, playerDuration || 0)}
                      onChange={(event) => seekPlayback(Number(event.target.value))}
                      aria-label="Seek through film"
                    />
                    <button type="button" onClick={toggleMute} aria-label={playerMuted ? "Unmute film" : "Mute film"}>{playerMuted ? "Muted" : "Sound"}</button>
                    <button type="button" onClick={enterFullscreen} aria-label="Enter fullscreen">Full</button>
                  </div>
                </>
              ) : (
                <>
                  {activeVideo.artwork && <img src={activeVideo.artwork} alt="" />}
                  <div className="officialPlayerError" role="status">
                    <span>Playback unavailable</span>
                    <strong>This preview did not load</strong>
                    <p>The film remains private and has not been replaced with an external link. Close the player and try again later.</p>
                  </div>
                </>
              )}
            </div>
            <footer className="officialPlayerMeta">
              <div>
                <span>{brandName} · Official film</span>
                <h2 id={`${activeVideo.item.id}-player-title`}>{cleanTitle(activeVideo.item.title)}</h2>
              </div>
              <p id={`${activeVideo.item.id}-player-status`}>
                {playerError ? "The private TNGO preview could not be loaded." : "Private TNGO preview ready."} {disclosure}
              </p>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}

function cleanTitle(title: string) {
  return title
    .replace(/\.(mp4|mov|m4v|webm|mkv|jpe?g|png|webp)$/i, "")
    .replace(/(?:^|\s)(?:reel spec|final|draft \d+|v\d+)(?:\s|$)/gi, " ")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sectionId(section: string) {
  return section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function sectionRank(section: string, preferredOrder: string[]) {
  const rank = preferredOrder.indexOf(section);
  return rank === -1 ? preferredOrder.length : rank;
}

function isPlaybackReady(item: MediaItem) {
  return item.playbackStatus === "private_preview_ready" && Boolean(item.previewPlaybackPath);
}

function formatTime(value: number) {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}
