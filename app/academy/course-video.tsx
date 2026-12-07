"use client";
/**
 * The Academy course video: TngoPlayer plays the lesson (its controls cover play, the timeline,
 * time, speed, captions, quality, picture-in-picture and fullscreen), and this component adds the
 * Academy's study tools beneath it: chapter and note markers, ±10 s, slow motion, an A–B loop and
 * frame step. It also keeps the learner's place through Academy resume.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import "./course-video.css";
import { createAcademyResume, type ResumeStatus } from "../../lib/client/academy-resume";
import { TngoPlayer, type TngoPlayerPhase } from "../player/tngo-player";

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
  /** The approved learner frame: the player fills the frame's media slot, and the study bar
   * also marks the lesson's notes (seconds) on its timeline. */
  frame?: { notes?: number[] };
};

const INTERRUPTED = "Playback was interrupted. Reload the video to try again.";
const UNAVAILABLE = "Video playback is temporarily unavailable. Try again shortly.";
const SLOW_MOTION = 0.25;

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
  const media = useRef<HTMLVideoElement | null>(null);
  // Where a player that has gone stopped, and whether it was playing: its session's last save
  // and a reload use them.
  const detached = useRef({ seconds: 0, playing: false });
  const detachMedia = useRef<() => void>(() => {});
  const viewRecorded = useRef(false);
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
  const [loop, setLoop] = useState<{ a: number; b: number | null } | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [resumeStatus, setResumeStatus] = useState<ResumeStatus | null>(null);
  const [duration, setDuration] = useState(0);
  const [slow, setSlow] = useState(false);
  // The playable manifest for one load (endpoint, manifest and attempt); a stale one never plays.
  const load = `${endpoint ?? ""}\n${manifestUrl ?? ""}\n${resumeEndpoint ?? ""}\n${attempt}`;
  const [loaded, setLoaded] = useState<{ load: string; url: string } | null>(null);
  const source = loaded?.load === load ? loaded.url : null;
  const failed = Boolean(error);

  // Event handlers read the latest props and loop through this ref, so the media listeners are
  // attached once per player.
  const latest = useRef({ loop, muted, onTimeChange, onPlaybackChange, onReady, viewEndpoint });
  useEffect(() => {
    latest.current = { loop, muted, onTimeChange, onPlaybackChange, onReady, viewEndpoint };
  });

  const record = useCallback(() => {
    const element = media.current;
    if (element && mediaReady.current && session.current) {
      lastSaveAt.current = Date.now();
      void session.current.record(element.currentTime * 1000);
    }
  }, []);

  const onMedia = useCallback(
    (element: HTMLVideoElement | null) => {
      const previous = media.current;
      detachMedia.current();
      detachMedia.current = () => {};
      if (previous) detached.current = { seconds: previous.currentTime, playing: !previous.paused };
      media.current = element;
      if (!element) return;
      element.muted = latest.current.muted;
      const metadata = () => {
        const length = Number.isFinite(element.duration) ? element.duration : savedPosition.current;
        setDuration(Number.isFinite(element.duration) ? element.duration : 0);
        if (savedPosition.current > 0)
          element.currentTime = Math.min(savedPosition.current, length);
        mediaReady.current = true;
      };
      const data = () => {
        if (retryPosition.current?.playing) void element.play().catch(() => {});
        retryPosition.current = null;
        latest.current.onReady?.();
      };
      const time = () => {
        const { loop: span, onTimeChange: report } = latest.current;
        if (span && span.b !== null && element.currentTime >= span.b) element.currentTime = span.a;
        report?.(element.currentTime);
        if (Date.now() - lastSaveAt.current >= 15000) record();
      };
      const playing = () => {
        const view = latest.current.viewEndpoint;
        if (view && !viewRecorded.current) {
          viewRecorded.current = true;
          void fetch(view, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id: crypto.randomUUID() }),
          }).catch(() => {});
        }
      };
      const play = () => latest.current.onPlaybackChange?.(true);
      const pause = () => {
        record();
        latest.current.onPlaybackChange?.(false);
      };
      const ended = () => {
        record();
        latest.current.onPlaybackChange?.(false);
      };
      const rate = () => setSlow(element.playbackRate === SLOW_MOTION);
      const listeners: Array<[string, () => void]> = [
        ["loadedmetadata", metadata],
        ["loadeddata", data],
        ["timeupdate", time],
        ["playing", playing],
        ["play", play],
        ["pause", pause],
        ["seeked", record],
        ["ended", ended],
        ["ratechange", rate],
      ];
      for (const [name, listener] of listeners) element.addEventListener(name, listener);
      detachMedia.current = () => {
        for (const [name, listener] of listeners) element.removeEventListener(name, listener);
      };
    },
    [record],
  );

  useEffect(() => {
    if (pauseRequested) media.current?.pause();
  }, [pauseRequested]);
  useEffect(() => {
    if (resumeRequest) void media.current?.play().catch(() => {});
  }, [resumeRequest]);
  useEffect(() => {
    if (seekTo === undefined) return;
    if (media.current) media.current.currentTime = Math.max(0, seekTo);
    else savedPosition.current = Math.max(0, seekTo);
  }, [seekTo]);
  useEffect(() => () => detachMedia.current(), []);

  useEffect(() => {
    const controller = new AbortController();
    mediaReady.current = false;
    savedPosition.current = 0;
    session.current = null;
    const position = () => media.current?.currentTime ?? detached.current.seconds;
    const savePosition = () => {
      if (mediaReady.current && session.current) void session.current.record(position() * 1000);
    };
    const hide = () => {
      if (document.visibilityState === "hidden") savePosition();
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", savePosition);
    const run = async () => {
      let url = manifestUrl;
      let revision: string | null = null;
      if (!url && endpoint) {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(UNAVAILABLE);
        const playback = (await response.json()) as {
          manifestUrl?: unknown;
          mediaRevision?: unknown;
        } | null;
        url = typeof playback?.manifestUrl === "string" ? playback.manifestUrl : undefined;
        revision = typeof playback?.mediaRevision === "string" ? playback.mediaRevision : null;
      }
      if (controller.signal.aborted) return;
      if (!url?.trim()) throw new Error(UNAVAILABLE);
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
      setLoaded({ load, url });
    };
    void run().catch(() => {
      if (!controller.signal.aborted) setError(UNAVAILABLE);
    });
    return () => {
      controller.abort();
      if (session.current)
        retiringWrite.current = session.current.close(
          mediaReady.current ? position() * 1000 : undefined,
        );
      session.current = null;
      mediaReady.current = false;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", savePosition);
    };
  }, [endpoint, manifestUrl, resumeEndpoint, attempt, load]);

  const onPhase = useCallback((phase: TngoPlayerPhase) => {
    if (phase === "error") setError(INTERRUPTED);
  }, []);

  const reload = (preserveLocalPosition: boolean) => {
    const element = media.current;
    const last = element
      ? { seconds: element.currentTime, playing: !element.paused }
      : detached.current;
    retryPosition.current =
      preserveLocalPosition && resumeStatus !== "conflict"
        ? { ...last, revision: mediaRevision.current }
        : null;
    setError("");
    setResumeStatus(null);
    setAttempt((value) => value + 1);
  };

  const step = (direction: number) => {
    const element = media.current;
    if (!element) return;
    element.pause();
    element.currentTime = Math.max(
      0,
      Math.min(element.duration || Infinity, element.currentTime + direction / frameRate),
    );
  };
  const jump = (delta: number) => {
    const element = media.current;
    if (element)
      element.currentTime = Math.max(
        0,
        Math.min(element.duration || Infinity, element.currentTime + delta),
      );
  };
  const seek = (seconds: number) => {
    if (media.current) media.current.currentTime = seconds;
  };
  const at = (seconds: number) => `${Math.max(0, Math.min(100, (seconds / duration) * 100))}%`;
  const notes = frame?.notes ?? [];

  return (
    <div
      className="academyCourseVideo"
      data-frame-player={frame ? "true" : undefined}
      data-orientation={aspectRatio}
    >
      {source && !failed ? (
        <TngoPlayer
          key={`${attempt}:${source}`}
          mode="film"
          title={title}
          manifestUrl={source}
          poster={poster}
          captionsEndpoint={captionsEndpoint}
          startOnMount={autoPlay || attempt > 0}
          onMedia={onMedia}
          onPhaseChange={onPhase}
          className="acPlayer"
        />
      ) : null}
      {source && !failed ? (
        <div className="acStudyControls" role="group" aria-label="Study controls">
          {duration > 0 && (chapters.length > 0 || notes.length > 0) ? (
            <div className="acTimelineMarkers" role="group" aria-label="Timeline markers">
              {chapters.map((chapter) => (
                <button
                  key={`c${chapter.seconds}:${chapter.title}`}
                  type="button"
                  className="acTimelineMarker"
                  style={{ left: at(chapter.seconds) } as CSSProperties}
                  title={chapter.title}
                  aria-label={`Chapter · ${chapter.title}`}
                  onClick={() => seek(chapter.seconds)}
                />
              ))}
              {notes.map((seconds) => (
                <button
                  key={`n${seconds}`}
                  type="button"
                  className="acTimelineNote"
                  style={{ left: at(seconds) } as CSSProperties}
                  aria-label={`Note at ${clock(seconds)}`}
                  onClick={() => seek(seconds)}
                />
              ))}
            </div>
          ) : null}
          <div className="acStudyRow">
            <button type="button" onClick={() => jump(-10)} aria-label="Back 10 seconds">
              −10s
            </button>
            <button type="button" onClick={() => jump(10)} aria-label="Forward 10 seconds">
              +10s
            </button>
            <button
              type="button"
              aria-pressed={slow}
              onClick={() => {
                if (media.current) media.current.playbackRate = slow ? 1 : SLOW_MOTION;
              }}
            >
              Slow-mo 0.25×
            </button>
            <button
              type="button"
              aria-pressed={Boolean(loop)}
              aria-label={
                !loop ? "Set loop start" : loop.b === null ? "Set loop end" : "Clear loop"
              }
              onClick={() => {
                const time = media.current?.currentTime ?? 0;
                if (!loop) setLoop({ a: time, b: null });
                else if (loop.b === null && time > loop.a) setLoop({ ...loop, b: time });
                else setLoop(null);
              }}
            >
              {!loop ? "Loop A–B" : loop.b === null ? "Set B" : "Clear A–B"}
            </button>
            <span className="acStudyStep" role="group" aria-label="Frame step">
              Frame
              <button type="button" onClick={() => step(-1)} aria-label="Previous frame">
                ◂
              </button>
              <button type="button" onClick={() => step(1)} aria-label="Next frame">
                ▸
              </button>
            </span>
            {chapters.length > 0 ? (
              <label>
                Chapters{" "}
                <select defaultValue="" onChange={(event) => seek(Number(event.target.value))}>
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
            ) : null}
          </div>
        </div>
      ) : null}
      {!source && !failed && <p role="status">Preparing your video…</p>}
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
