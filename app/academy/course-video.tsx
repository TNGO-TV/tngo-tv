"use client";
import { useEffect, useRef, useState } from "react";

export function CourseVideo({ endpoint, title, manifestUrl, onReady, poster, aspectRatio = "landscape" }: { endpoint?:string; title:string; manifestUrl?:string; onReady?:()=>void; poster?:string; aspectRatio?:"landscape"|"portrait" }) {
  const video = useRef<HTMLVideoElement>(null);
  const resumeAt = useRef(0);
  const resumePlaying = useRef(false);
  const [error,setError] = useState("");
  const [loading,setLoading] = useState(true);
  const [attempt,setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let destroy: (() => void) | undefined;
    const element = video.current;
    const run = async () => {
      let source = manifestUrl;
      if (!source && endpoint) {
        const response = await fetch(endpoint,{ cache:"no-store",signal:controller.signal });
        if (!response.ok) throw new Error("Video playback is temporarily unavailable.");
        source = ((await response.json()) as {manifestUrl:string}).manifestUrl;
      }
      if (controller.signal.aborted || !element) return;
      if (typeof source !== "string" || !source.trim()) {
        throw new Error("Video playback is temporarily unavailable.");
      }
      if (element.canPlayType("application/vnd.apple.mpegurl")) element.src=source;
      else {
        const Hls = (await import("hls.js")).default;
        if (controller.signal.aborted) return;
        if (!Hls.isSupported()) throw new Error("This browser cannot play this video.");
        const hls = new Hls(); destroy=() => hls.destroy();
        hls.on(Hls.Events.ERROR,(_event,data) => { if(data.fatal && !controller.signal.aborted) setError("Playback was interrupted. Reload the video to try again."); });
        hls.loadSource(source);hls.attachMedia(element);
      }
      setLoading(false);
    };
    void run().catch(() => { if (!controller.signal.aborted) { setLoading(false);setError("Video playback is temporarily unavailable. Try again shortly."); } });
    return () => { controller.abort(); destroy?.(); if(element) { element.removeAttribute("src");element.load(); } };
  },[endpoint,manifestUrl,attempt]);
  return <div className="academyCourseVideo">
    <video ref={video} poster={poster} onLoadedData={() => { const element = video.current; if (element && resumeAt.current > 0) { element.currentTime = resumeAt.current; resumeAt.current = 0; if (resumePlaying.current) void element.play().catch(() => {}); } onReady?.(); }} controls playsInline preload="metadata" aria-label={title} onError={() => setError("Playback was interrupted. Reload the video to try again.")} style={{width:"100%",aspectRatio:aspectRatio === "portrait" ? "9 / 16" : "16 / 9",background:"#050705"}} />
    {loading && <p role="status">Preparing your video…</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" onClick={() => { resumeAt.current = video.current?.currentTime ?? 0; resumePlaying.current = Boolean(video.current && !video.current.paused); setError("");setLoading(true);setAttempt((value) => value+1); }}>Reload video</button></div>}
  </div>;
}
