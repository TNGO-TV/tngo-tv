"use client";
/**
 * Plays one Story in TngoPlayer. A Story made in the Story editor shows only its chosen 9:16
 * window of the source and only its chosen start-to-end part; progress is reported across that
 * part, and the Story ends when the part ends.
 */
import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import { storyPlacement, type StoryEdit } from "../../lib/domain/story-edit";
import { TngoPlayer } from "../player/tngo-player";
import "./story-playback.css";

export function StoryPlayback({
  title,
  manifestUrl,
  poster,
  edit,
  onProgress,
  onEnded,
  paused = false,
}: {
  title: string;
  manifestUrl: string;
  poster?: string;
  edit: StoryEdit | null;
  onProgress: (fraction: number) => void;
  onEnded: () => void;
  paused?: boolean;
}) {
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const video = mediaRef.current;
    if (!video) return;
    if (paused) video.pause();
    else void video.play().catch(() => {});
  }, [paused]);
  const callbacks = useRef({ onProgress, onEnded, edit });
  useEffect(() => {
    callbacks.current = { onProgress, onEnded, edit };
  });
  const detach = useRef<() => void>(() => {});
  const onMedia = useCallback((media: HTMLVideoElement | null) => {
    detach.current();
    detach.current = () => {};
    mediaRef.current = media;
    if (!media) return;
    const startAtWindow = () => {
      const part = callbacks.current.edit;
      if (part) media.currentTime = part.start;
    };
    const progress = () => {
      const { edit: part, onProgress: report, onEnded: finish } = callbacks.current;
      const start = part?.start ?? 0,
        end = part?.end ?? media.duration;
      if (part && media.currentTime >= part.end) {
        media.pause();
        media.currentTime = part.start;
        finish();
        return;
      }
      report(end > start ? Math.max(0, media.currentTime - start) / (end - start) : 0);
    };
    const ended = () => callbacks.current.onEnded();
    if (media.readyState >= HTMLMediaElement.HAVE_METADATA) startAtWindow();
    media.addEventListener("loadedmetadata", startAtWindow);
    media.addEventListener("timeupdate", progress);
    media.addEventListener("ended", ended);
    detach.current = () => {
      media.removeEventListener("loadedmetadata", startAtWindow);
      media.removeEventListener("timeupdate", progress);
      media.removeEventListener("ended", ended);
    };
  }, []);
  useEffect(() => () => detach.current(), []);
  const place = storyPlacement(edit);
  const style = {
    "--story-left": `${place.left * 100}%`,
    "--story-top": `${place.top * 100}%`,
    "--story-width": `${place.width * 100}%`,
    "--story-height": `${place.height * 100}%`,
  } as CSSProperties;
  return (
    <TngoPlayer
      mode="film"
      title={title}
      manifestUrl={manifestUrl}
      poster={edit ? undefined : poster}
      qualityMonitoring
      startOnMount
      onMedia={onMedia}
      className={edit ? "storyPlayback storyWindow" : "storyPlayback"}
      style={style}
    />
  );
}
