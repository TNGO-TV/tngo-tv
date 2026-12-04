"use client";
import { useEffect, useRef, useState } from "react";
import "./course-video.css";
import { createAcademyResume, type ResumeStatus } from "../../lib/client/academy-resume";

type Props = {
  endpoint?: string;
  title: string;
  manifestUrl?: string;
  onReady?: () => void;
  poster?: string;
  aspectRatio?: "landscape" | "portrait";
  resumeEndpoint?: string;
  captionsEndpoint?: string;
  onTimeChange?: (seconds: number) => void;
  seekTo?: number;
  chapters?: Array<{ title: string; seconds: number }>;
  frameRate?: number;
  viewEndpoint?: string;
  pauseRequested?: boolean;
  resumeRequest?: number;
  autoPlay?: boolean;
  muted?: boolean;
  onPlaybackChange?: (playing: boolean) => void;
  /** The approved learner frame's own player controls (desktop and TV) instead of the browser's:
   * timeline with chapter breaks and note markers (seconds), then play, ±10 s, time, speed,
   * slow motion, A–B loop, frame step, captions, quality, picture-in-picture and fullscreen. */
  frame?: { notes?: number[] };
};

export function CourseVideo({
  endpoint,
  title,
  manifestUrl,
  onReady,
  poster,
  aspectRatio = "landscape",
  resumeEndpoint,
  captionsEndpoint,
  onTimeChange,
  seekTo,
  chapters = [],
  frameRate = 30,
  viewEndpoint,
  pauseRequested,
  resumeRequest,
  autoPlay = false,
  muted = false,
  onPlaybackChange,
  frame,
}: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const viewRecorded = useRef(false);
  const hlsPlayer = useRef<import("hls.js").default | null>(null);
  const actualFrameRate = useRef(frameRate);
  const [qualities, setQualities] = useState<Array<{ index: number; height: number }>>([]);
  const [quality, setQuality] = useState(-1);
  useEffect(() => {
    if (pauseRequested) video.current?.pause();
  }, [pauseRequested]);
  useEffect(() => {
    if (resumeRequest) void video.current?.play().catch(() => {});
  }, [resumeRequest]);
  const savedPosition = useRef(0);
  const retryPosition = useRef<{
    seconds: number;
    playing: boolean;
    revision: string | null;
  } | null>(null);
  const mediaRevision = useRef<string | null>(null);
  const session = useRef<ReturnType<typeof createAcademyResume> | null>(null);
  const retiringWrite = useRef<Promise<void> | null>(null);
  const mediaReady = useRef(false);
  const lastSaveAt = useRef(0);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState<{ a: number; b: number | null } | null>(null);
  useEffect(() => {
    if (video.current && seekTo !== undefined) video.current.currentTime = Math.max(0, seekTo);
  }, [seekTo]);
  const step = (direction: number) => {
    if (!video.current) return;
    video.current.pause();
    video.current.currentTime = Math.max(
      0,
      Math.min(
        video.current.duration || Infinity,
        video.current.currentTime + direction / actualFrameRate.current,
      ),
    );
  };
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [resumeStatus, setResumeStatus] = useState<ResumeStatus | null>(null);
  const [duration, setDuration] = useState(0);
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(true);
  const [captions, setCaptions] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    const element = video.current;
    mediaReady.current = false;
    savedPosition.current = 0;
    session.current = null;
    const savePosition = () => {
      if (element && mediaReady.current && session.current)
        void session.current.record(element.currentTime * 1000);
    };
    const hide = () => {
      if (document.visibilityState === "hidden") savePosition();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", savePosition);
    const run = async () => {
      let source = manifestUrl;
      let revision: string | null = null;
      if (!source && endpoint) {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Video playback is temporarily unavailable.");
        const playback = (await response.json()) as {
          manifestUrl?: unknown;
          mediaRevision?: unknown;
        } | null;
        source = typeof playback?.manifestUrl === "string" ? playback.manifestUrl : undefined;
        revision = typeof playback?.mediaRevision === "string" ? playback.mediaRevision : null;
      }
      if (controller.signal.aborted || !element) return;
      if (!source?.trim()) throw new Error("Video playback is temporarily unavailable.");
      mediaRevision.current = revision;
      if (resumeEndpoint && revision) {
        // A replacement player reads only after its own prior writer settles.
        await retiringWrite.current;
        if (controller.signal.aborted) return;
        const current = createAcademyResume({
          endpoint: resumeEndpoint,
          mediaRevision: revision,
          onStatus: (status) => {
            if (!controller.signal.aborted) setResumeStatus(status);
          },
        });
        const resumeAbort = new AbortController();
        const cancelResume = () => resumeAbort.abort();
        controller.signal.addEventListener("abort", cancelResume, { once: true });
        const resumeTimeout = window.setTimeout(cancelResume, 4000);
        try {
          const stored = await current.load(resumeAbort.signal);
          if (controller.signal.aborted) return;
          savedPosition.current = stored.positionMs / 1000;
          session.current = current;
        } catch {
          if (controller.signal.aborted) return;
          setResumeStatus("unavailable");
        } finally {
          window.clearTimeout(resumeTimeout);
          controller.signal.removeEventListener("abort", cancelResume);
        }
      } else if (resumeEndpoint) setResumeStatus("unavailable");
      const retry = retryPosition.current;
      if (retry && retry.revision === revision) savedPosition.current = retry.seconds;
      else retryPosition.current = null;
      if (element.canPlayType("application/vnd.apple.mpegurl")) element.src = source;
      else {
        const Hls = (await import("hls.js")).default;
        if (controller.signal.aborted) return;
        if (!Hls.isSupported()) throw new Error("This browser cannot play this video.");
        const hls = new Hls();
        hlsPlayer.current = hls;
        destroy = () => {
          hls.destroy();
          hlsPlayer.current = null;
        };
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          if (!controller.signal.aborted)
            setQualities(
              hls.levels
                .map((level, index) => ({ index, height: level.height }))
                .filter((level) => level.height > 0),
            );
        });
        hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
          const fps = hls.levels[data.level]?.frameRate;
          if (fps > 0) actualFrameRate.current = fps;
        });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal && !controller.signal.aborted)
            setError("Playback was interrupted. Reload the video to try again.");
        });
        hls.loadSource(source);
        hls.attachMedia(element);
      }
      setLoading(false);
    };
    void run().catch(() => {
      if (!controller.signal.aborted) {
        setLoading(false);
        setError("Video playback is temporarily unavailable. Try again shortly.");
      }
    });
    return () => {
      controller.abort();
      if (session.current)
        retiringWrite.current = session.current.close(
          element && mediaReady.current ? element.currentTime * 1000 : undefined,
        );
      session.current = null;
      mediaReady.current = false;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", savePosition);
      destroy?.();
      if (element) {
        element.removeAttribute("src");
        element.load();
      }
    };
  }, [endpoint, manifestUrl, resumeEndpoint, attempt]);

  const record = () => {
    if (video.current && mediaReady.current && session.current) {
      lastSaveAt.current = Date.now();
      void session.current.record(video.current.currentTime * 1000);
    }
  };
  const reload = (preserveLocalPosition: boolean) => {
    retryPosition.current =
      preserveLocalPosition && resumeStatus !== "conflict"
        ? {
            seconds: video.current?.currentTime ?? 0,
            playing: Boolean(video.current && !video.current.paused),
            revision: mediaRevision.current,
          }
        : null;
    setError("");
    setLoading(true);
    setResumeStatus(null);
    setAttempt((value) => value + 1);
  };

  return (
    <div className="academyCourseVideo" data-frame-player={frame ? "true" : undefined}>
      <video
        ref={video}
        poster={poster}
        autoPlay={autoPlay}
        muted={muted}
        controls={!frame}
        playsInline
        preload="metadata"
        aria-label={title}
        onLoadedMetadata={() => {
          const element = video.current;
          if (!element) return;
          const length = Number.isFinite(element.duration)
            ? element.duration
            : savedPosition.current;
          setDuration(Number.isFinite(element.duration) ? element.duration : 0);
          if (savedPosition.current > 0)
            element.currentTime = Math.min(savedPosition.current, length);
          mediaReady.current = true;
        }}
        onLoadedData={() => {
          if (retryPosition.current?.playing) void video.current?.play().catch(() => {});
          retryPosition.current = null;
          onReady?.();
        }}
        onTimeUpdate={() => {
          const element = video.current;
          if (element) {
            if (loop?.b !== null && loop?.b !== undefined && element.currentTime >= loop.b)
              element.currentTime = loop.a;
            onTimeChange?.(element.currentTime);
            setCurrent(element.currentTime);
          }
          if (Date.now() - lastSaveAt.current >= 15000) record();
        }}
        onPlaying={() => {
          if (viewEndpoint && !viewRecorded.current) {
            viewRecorded.current = true;
            void fetch(viewEndpoint, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ id: crypto.randomUUID() }),
            }).catch(() => {});
          }
        }}
        onPlay={() => {
          setPaused(false);
          onPlaybackChange?.(true);
        }}
        onPause={() => {
          setPaused(true);
          record();
          onPlaybackChange?.(false);
        }}
        onSeeked={record}
        onEnded={() => {
          record();
          onPlaybackChange?.(false);
        }}
        onError={() => setError("Playback was interrupted. Reload the video to try again.")}
        style={{
          width: "100%",
          aspectRatio: frame ? undefined : aspectRatio === "portrait" ? "9 / 16" : "16 / 9",
          background: "var(--deep)",
        }}
      >
        {captionsEndpoint && (
          <track kind="captions" src={captionsEndpoint} srcLang="und" label="Captions" default />
        )}
      </video>
      {frame ? (
        <FrameControls
          video={video}
          duration={duration}
          current={current}
          paused={paused}
          speed={speed}
          setSpeed={setSpeed}
          loop={loop}
          setLoop={setLoop}
          step={step}
          captions={captions}
          setCaptions={setCaptions}
          hasCaptions={Boolean(captionsEndpoint)}
          qualities={qualities}
          quality={quality}
          setQuality={(level) => {
            setQuality(level);
            if (hlsPlayer.current) hlsPlayer.current.currentLevel = level;
          }}
          chapters={chapters}
          notes={frame.notes ?? []}
          fail={setError}
        />
      ) : (
        <div className="acPlayerControls" role="group" aria-label="Playback controls">
          <label>
            Speed{" "}
            <select
              aria-label="Playback speed"
              value={speed}
              onChange={(event) => {
                const value = Number(event.target.value);
                setSpeed(value);
                if (video.current) video.current.playbackRate = value;
              }}
            >
              {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => (
                <option key={value} value={value}>
                  {value}×
                </option>
              ))}
            </select>
          </label>
          {qualities.length > 0 && (
            <label>
              Quality{" "}
              <select
                value={quality}
                onChange={(event) => {
                  const level = Number(event.target.value);
                  setQuality(level);
                  if (hlsPlayer.current) hlsPlayer.current.currentLevel = level;
                }}
              >
                <option value={-1}>Auto</option>
                {qualities.map((level) => (
                  <option key={level.index} value={level.index}>
                    {level.height}p
                  </option>
                ))}
              </select>
            </label>
          )}
          <button type="button" onClick={() => step(-1)} aria-label="Previous frame">
            ◀
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next frame">
            ▶
          </button>
          <button
            type="button"
            aria-pressed={Boolean(loop)}
            onClick={() => {
              const time = video.current?.currentTime ?? 0;
              if (!loop) setLoop({ a: time, b: null });
              else if (loop.b === null && time > loop.a) setLoop({ ...loop, b: time });
              else setLoop(null);
            }}
          >
            {!loop ? "Set A" : loop.b === null ? "Set B" : "Clear A–B loop"}
          </button>
          <button
            type="button"
            onClick={() => {
              const element = video.current;
              if (!element) return;
              if (document.pictureInPictureElement)
                void document
                  .exitPictureInPicture()
                  .catch(() => setError("Picture-in-picture unavailable"));
              else if (document.pictureInPictureEnabled)
                void element
                  .requestPictureInPicture()
                  .catch(() => setError("Picture-in-picture unavailable"));
            }}
          >
            PiP
          </button>
          {chapters.length > 0 && (
            <label>
              Chapters{" "}
              <select
                defaultValue=""
                onChange={(event) => {
                  if (video.current) video.current.currentTime = Number(event.target.value);
                }}
              >
                <option value="" disabled>
                  Chapters
                </option>
                {chapters.map((chapter) => (
                  <option key={chapter.seconds} value={chapter.seconds}>
                    {chapter.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={() => {
              const element = video.current;
              if (!element) return;
              const root = element.closest(".academyCourseVideo") as HTMLElement | null;
              const target = root ?? element;
              if (document.fullscreenElement)
                void document.exitFullscreen().catch(() => setError("Fullscreen unavailable"));
              else
                void target.requestFullscreen?.().catch(() => setError("Fullscreen unavailable"));
            }}
          >
            Fullscreen
          </button>
        </div>
      )}
      {!frame && chapters.length > 0 && duration > 0 && (
        <div className="acTimelineMarkers" role="group" aria-label="Timeline markers">
          {chapters.map((chapter) => {
            const pct = Math.max(0, Math.min(100, (chapter.seconds / duration) * 100));
            return (
              <button
                key={`${chapter.seconds}:${chapter.title}`}
                type="button"
                className="acTimelineMarker"
                style={{ left: `${pct}%` }}
                title={chapter.title}
                aria-label={`Marker · ${chapter.title}`}
                onClick={() => {
                  if (video.current) video.current.currentTime = chapter.seconds;
                }}
              />
            );
          })}
        </div>
      )}
      {loading && <p role="status">Preparing your video…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => reload(true)}>
            Reload video
          </button>
        </div>
      )}
      {resumeEndpoint && resumeStatus === "error" && (
        <div role="status">
          <p>Your place could not be saved. You can keep watching.</p>
          <button type="button" onClick={() => void session.current?.retry()}>
            Retry saving your place
          </button>
        </div>
      )}
      {resumeEndpoint && (resumeStatus === "conflict" || resumeStatus === "unavailable") && (
        <div role="status">
          <p>
            {resumeStatus === "conflict"
              ? "Your saved place changed in another session. Reload the video to reconnect."
              : "Your saved place is unavailable. You can keep watching."}
          </p>
          <button type="button" onClick={() => reload(false)}>
            Reconnect saved progress
          </button>
        </div>
      )}
    </div>
  );
}

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75];

/** The learner frame's player controls (frame 134:4179 "Player controls (Mux)"), drawn with
 * ordinary CSS: a timeline over the foot of the video, then one row of pill controls. */
function FrameControls({
  video,
  duration,
  current,
  paused,
  speed,
  setSpeed,
  loop,
  setLoop,
  step,
  captions,
  setCaptions,
  hasCaptions,
  qualities,
  quality,
  setQuality,
  chapters,
  notes,
  fail,
}: {
  video: React.RefObject<HTMLVideoElement | null>;
  duration: number;
  current: number;
  paused: boolean;
  speed: number;
  setSpeed: (value: number) => void;
  loop: { a: number; b: number | null } | null;
  setLoop: (value: { a: number; b: number | null } | null) => void;
  step: (direction: number) => void;
  captions: boolean;
  setCaptions: (value: boolean) => void;
  hasCaptions: boolean;
  qualities: Array<{ index: number; height: number }>;
  quality: number;
  setQuality: (level: number) => void;
  chapters: Array<{ title: string; seconds: number }>;
  notes: number[];
  fail: (message: string) => void;
}) {
  const element = () => video.current;
  const at = (seconds: number) =>
    duration > 0 ? `${Math.max(0, Math.min(100, (seconds / duration) * 100))}%` : "0%";
  const rate = (value: number) => {
    setSpeed(value);
    if (element()) element()!.playbackRate = value;
  };
  const jump = (delta: number) => {
    const media = element();
    if (media)
      media.currentTime = Math.max(0, Math.min(duration || Infinity, media.currentTime + delta));
  };
  const levels = [-1, ...qualities.map((level) => level.index)];
  const qualityLabel =
    quality < 0
      ? "Auto HD"
      : `${qualities.find((level) => level.index === quality)?.height ?? ""}p`;
  return (
    <div className="acFrameControls" role="group" aria-label="Playback controls">
      <div className="acFrameTimeline" style={{ "--played": at(current) } as React.CSSProperties}>
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(current, duration || 0)}
          aria-valuetext={`${clock(current)} of ${clock(duration)}`}
          onChange={(event) => {
            const media = element();
            if (media) media.currentTime = Number(event.target.value);
          }}
        />
        {chapters
          .filter((chapter) => chapter.seconds > 0)
          .map((chapter) => (
            <span
              key={`c${chapter.seconds}`}
              className="acFrameChapter"
              style={{ left: at(chapter.seconds) }}
              title={chapter.title}
            />
          ))}
        {notes.map((seconds) => (
          <button
            key={`n${seconds}`}
            type="button"
            className="acFrameNote"
            style={{ left: at(seconds) }}
            aria-label={`Note at ${clock(seconds)}`}
            onClick={() => {
              const media = element();
              if (media) media.currentTime = seconds;
            }}
          />
        ))}
      </div>
      <div className="acFrameRow">
        <button
          type="button"
          className="acFramePlay"
          aria-label={paused ? "Play" : "Pause"}
          onClick={() => {
            const media = element();
            if (!media) return;
            if (media.paused) void media.play().catch(() => fail("Playback unavailable"));
            else media.pause();
          }}
        >
          <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            {paused ? (
              <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
            ) : (
              <path d="M6 4.5h4v15H6zM14 4.5h4v15h-4z" fill="currentColor" />
            )}
          </svg>
        </button>
        <button type="button" onClick={() => jump(-10)} aria-label="Back 10 seconds">
          −10s
        </button>
        <button type="button" onClick={() => jump(10)} aria-label="Forward 10 seconds">
          +10s
        </button>
        <span className="acFrameTime">
          {clock(current)} / {clock(duration)}
        </span>
        <span className="acFrameSpacer" />
        <button
          type="button"
          aria-label={`Playback speed ${speed}×`}
          onClick={() => rate(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1)}
        >
          Speed {speed === 0.25 ? 1 : speed}×
        </button>
        <button
          type="button"
          aria-pressed={speed === 0.25}
          onClick={() => rate(speed === 0.25 ? 1 : 0.25)}
        >
          Slow-mo 0.25×
        </button>
        <button
          type="button"
          aria-pressed={Boolean(loop)}
          aria-label={!loop ? "Set loop start" : loop.b === null ? "Set loop end" : "Clear loop"}
          onClick={() => {
            const time = element()?.currentTime ?? 0;
            if (!loop) setLoop({ a: time, b: null });
            else if (loop.b === null && time > loop.a) setLoop({ ...loop, b: time });
            else setLoop(null);
          }}
        >
          {!loop ? "Loop A–B" : loop.b === null ? "Set B" : "Clear A–B"}
        </button>
        <span className="acFrameStep" role="group" aria-label="Frame step">
          Frame
          <button type="button" onClick={() => step(-1)} aria-label="Previous frame">
            ◂
          </button>
          <button type="button" onClick={() => step(1)} aria-label="Next frame">
            ▸
          </button>
        </span>
        <button
          type="button"
          aria-pressed={hasCaptions && captions}
          disabled={!hasCaptions}
          onClick={() => {
            const track = element()?.textTracks[0];
            if (track) track.mode = captions ? "hidden" : "showing";
            setCaptions(!captions);
          }}
        >
          CC
        </button>
        <button
          type="button"
          aria-label={`Quality ${qualityLabel}`}
          disabled={qualities.length === 0}
          onClick={() => setQuality(levels[(levels.indexOf(quality) + 1) % levels.length] ?? -1)}
        >
          {qualityLabel}
        </button>
        <button
          type="button"
          onClick={() => {
            const media = element();
            if (!media) return;
            if (document.pictureInPictureElement)
              void document
                .exitPictureInPicture()
                .catch(() => fail("Picture-in-picture unavailable"));
            else if (document.pictureInPictureEnabled)
              void media
                .requestPictureInPicture()
                .catch(() => fail("Picture-in-picture unavailable"));
          }}
        >
          PiP
        </button>
        <button
          type="button"
          aria-label="Fullscreen"
          onClick={() => {
            const media = element();
            if (!media) return;
            const target = (media.closest(".academyCourseVideo") as HTMLElement | null) ?? media;
            if (document.fullscreenElement)
              void document.exitFullscreen().catch(() => fail("Fullscreen unavailable"));
            else void target.requestFullscreen?.().catch(() => fail("Fullscreen unavailable"));
          }}
        >
          ⛶
        </button>
      </div>
    </div>
  );
}
