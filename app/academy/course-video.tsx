"use client";
import { useEffect, useRef, useState } from "react";
import { createAcademyResume, type ResumeStatus } from "../../lib/client/academy-resume";

type Props = { endpoint?: string; title: string; manifestUrl?: string; onReady?: () => void; poster?: string; aspectRatio?: "landscape" | "portrait"; resumeEndpoint?: string; captionsEndpoint?: string; preferMse?: boolean };

export function CourseVideo({ endpoint, title, manifestUrl, onReady, poster, aspectRatio = "landscape", resumeEndpoint, captionsEndpoint, preferMse = false }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const savedPosition = useRef(0);
  const retryPosition = useRef<{ seconds: number; playing: boolean; revision: string | null } | null>(null);
  const mediaRevision = useRef<string | null>(null);
  const session = useRef<ReturnType<typeof createAcademyResume> | null>(null);
  const retiringWrite = useRef<Promise<void> | null>(null);
  const mediaReady = useRef(false);
  const lastSaveAt = useRef(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [resumeStatus, setResumeStatus] = useState<ResumeStatus | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    const element = video.current;
    mediaReady.current = false;
    savedPosition.current = 0;
    session.current = null;
    const savePosition = () => {
      if (element && mediaReady.current && session.current) void session.current.record(element.currentTime * 1000);
    };
    const hide = () => { if (document.visibilityState === "hidden") savePosition(); };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", savePosition);
    const run = async () => {
      let source = manifestUrl;
      let revision: string | null = null;
      if (!source && endpoint) {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Video playback is temporarily unavailable.");
        const playback = await response.json() as { manifestUrl?: unknown; mediaRevision?: unknown } | null;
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
        const current = createAcademyResume({ endpoint: resumeEndpoint, mediaRevision: revision,
          onStatus: (status) => { if (!controller.signal.aborted) setResumeStatus(status); } });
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
      // Brands opts into the established MSE-first policy; Academy keeps its default.
      if (!preferMse && element.canPlayType("application/vnd.apple.mpegurl")) element.src = source;
      else {
        const Hls = (await import("hls.js")).default;
        if (controller.signal.aborted) return;
        if (!Hls.isSupported()) {
          if (preferMse && element.canPlayType("application/vnd.apple.mpegurl")) element.src = source;
          else throw new Error("This browser cannot play this video.");
        } else {
          const hls = new Hls(); destroy = () => hls.destroy();
          hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal && !controller.signal.aborted) setError("Playback was interrupted. Reload the video to try again."); });
          hls.loadSource(source); hls.attachMedia(element);
        }
      }
      setLoading(false);
    };
    void run().catch(() => { if (!controller.signal.aborted) { setLoading(false); setError("Video playback is temporarily unavailable. Try again shortly."); } });
    return () => {
      controller.abort();
      if (session.current) retiringWrite.current = session.current.close(element && mediaReady.current ? element.currentTime * 1000 : undefined);
      session.current = null; mediaReady.current = false;
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", savePosition);
      destroy?.();
      if (element) { element.removeAttribute("src"); element.load(); }
    };
  }, [endpoint, manifestUrl, resumeEndpoint, attempt, preferMse]);

  const record = () => {
    if (video.current && mediaReady.current && session.current) {
      lastSaveAt.current = Date.now();
      void session.current.record(video.current.currentTime * 1000);
    }
  };
  const reload = (preserveLocalPosition: boolean) => {
    retryPosition.current = preserveLocalPosition && resumeStatus !== "conflict"
      ? { seconds: video.current?.currentTime ?? 0, playing: Boolean(video.current && !video.current.paused), revision: mediaRevision.current }
      : null;
    setError(""); setLoading(true); setResumeStatus(null); setAttempt((value) => value + 1);
  };

  return <div className="academyCourseVideo">
    <video ref={video} poster={poster} controls playsInline preload="metadata" aria-label={title}
      onLoadedMetadata={() => {
        const element = video.current;
        if (!element) return;
        const duration = Number.isFinite(element.duration) ? element.duration : savedPosition.current;
        if (savedPosition.current > 0) element.currentTime = Math.min(savedPosition.current, duration);
        mediaReady.current = true;
      }}
      onLoadedData={() => { if (retryPosition.current?.playing) void video.current?.play().catch(() => {}); retryPosition.current = null; onReady?.(); }}
      onTimeUpdate={() => { if (Date.now() - lastSaveAt.current >= 15000) record(); }}
      onPause={record} onSeeked={record} onEnded={record}
      onError={() => setError("Playback was interrupted. Reload the video to try again.")}
      style={{ width: "100%", aspectRatio: aspectRatio === "portrait" ? "9 / 16" : "16 / 9", background: "#050605" }}>
      {captionsEndpoint && <track kind="captions" src={captionsEndpoint} srcLang="und" label="Captions" default />}
    </video>
    {loading && <p role="status">Preparing your video…</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" onClick={() => reload(true)}>Reload video</button></div>}
    {resumeEndpoint && resumeStatus === "error" && <div role="status"><p>Your place could not be saved. You can keep watching.</p><button type="button" onClick={() => void session.current?.retry()}>Retry saving your place</button></div>}
    {resumeEndpoint && (resumeStatus === "conflict" || resumeStatus === "unavailable") && <div role="status"><p>{resumeStatus === "conflict" ? "Your saved place changed in another session. Reload the video to reconnect." : "Your saved place is unavailable. You can keep watching."}</p><button type="button" onClick={() => reload(false)}>Reconnect saved progress</button></div>}
  </div>;
}
