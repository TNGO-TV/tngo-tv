"use client";
/**
 * The Video.js part of TngoPlayer. It is loaded only after the viewer presses Play, so pages with
 * many video tiles never download the player engine until it is needed.
 */
import "@videojs/react/video/neutral-skin.css";
import "@videojs/react/live-video/neutral-skin.css";
import { NeutralVideoSkin, VideoPlayer } from "@videojs/react/video";
import { LiveVideoPlayer, NeutralLiveVideoSkin } from "@videojs/react/live-video";
import { MuxVideo } from "@videojs/react/media/mux-video/hls-js";
import { MuxData } from "@videojs/react/extensions/mux-data";
import type { ReactNode } from "react";
import type { TngoPlayerPolicy, TngoPlayerSource } from "../../lib/domain/tngo-player";

export type TngoPlayerStageProps = {
  title: string;
  poster?: string;
  source: TngoPlayerSource;
  policy: TngoPlayerPolicy;
  captionsEndpoint?: string;
  qualityMonitoring: boolean;
  /** Receives the media element when it mounts and null when it unmounts. */
  onMedia: (element: HTMLVideoElement | null) => void;
  onFailed: () => void;
  /** Rendered over the video inside the player (Zin.Zan product pins). */
  children?: ReactNode;
};

export default function TngoPlayerStage({
  title,
  poster,
  source,
  policy,
  captionsEndpoint,
  qualityMonitoring,
  onMedia,
  onFailed,
  children,
}: TngoPlayerStageProps) {
  const media = (
    <MuxVideo
      ref={onMedia}
      {...(source.kind === "mux"
        ? { source: { playbackId: source.playbackId, playback: { token: source.token } } }
        : { src: source.src })}
      autoPlay
      playsInline
      crossOrigin={captionsEndpoint ? "anonymous" : undefined}
      onError={onFailed}
    >
      {captionsEndpoint ? (
        <track kind="captions" src={captionsEndpoint} srcLang="und" label="Captions" />
      ) : null}
    </MuxVideo>
  );
  // Mux Data reports playback quality only (startup, rebuffering, failures). It never receives a
  // viewer identity, and cookies are off; watch time goes to TNGO's backend instead.
  const monitoring =
    qualityMonitoring && policy.qualityMonitoring ? (
      <MuxData disableCookies playerSoftwareName="tngo-player" />
    ) : null;
  if (policy.preset === "live-video")
    return (
      <LiveVideoPlayer title={title} poster={poster}>
        <NeutralLiveVideoSkin className="tngoPlayerSkin">
          {media}
          {children}
        </NeutralLiveVideoSkin>
        {monitoring}
      </LiveVideoPlayer>
    );
  return (
    <VideoPlayer title={title} poster={poster}>
      <NeutralVideoSkin className="tngoPlayerSkin">
        {media}
        {children}
      </NeutralVideoSkin>
      {monitoring}
    </VideoPlayer>
  );
}
