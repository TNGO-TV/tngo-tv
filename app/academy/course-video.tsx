"use client";
import { useEffect, useRef, useState } from "react";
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
    <div className="academyCourseVideo">
      <video
        ref={video}
        poster={poster}
        autoPlay={autoPlay}
        muted={muted}
        controls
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
        onPlay={() => onPlaybackChange?.(true)}
        onPause={() => {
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
          aspectRatio: aspectRatio === "portrait" ? "9 / 16" : "16 / 9",
          background: "var(--deep)",
        }}
      >
        {captionsEndpoint && (
          <track kind="captions" src={captionsEndpoint} srcLang="und" label="Captions" default />
        )}
      </video>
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
            else void target.requestFullscreen?.().catch(() => setError("Fullscreen unavailable"));
          }}
        >
          Fullscreen
        </button>
      </div>
      {chapters.length > 0 && duration > 0 && (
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
