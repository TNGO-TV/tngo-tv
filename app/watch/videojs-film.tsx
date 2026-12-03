"use client";
import { CaptionsButton, MuteButton, PlayButton, TimeSlider } from "@videojs/react";
import { VideoPlayer } from "@videojs/react/video";
import { HlsJsVideo } from "@videojs/react/media/hlsjs-video";
import type { RefObject, VideoHTMLAttributes } from "react";
import { FilmControlIcon } from "./film-player";

type Props = {
  source: string;
  mediaProps: VideoHTMLAttributes<HTMLVideoElement>;
  videoRef: RefObject<HTMLVideoElement | null>;
  playing: boolean;
  muted: boolean;
  hasCaptions: boolean;
  fullscreen: boolean;
  showControls: boolean;
  toggleFullscreen: () => void;
};

export function VideojsFilm({
  source,
  mediaProps,
  videoRef,
  playing,
  muted,
  hasCaptions,
  fullscreen,
  showControls,
  toggleFullscreen,
}: Props) {
  return (
    <VideoPlayer>
      <HlsJsVideo {...mediaProps} ref={videoRef} src={source} preload="auto" autoPlay />
      {showControls && (
        <div className="filmPlayerControls">
          <TimeSlider.Root
            className="filmPlayerScrubber"
            aria-label="Seek"
            data-tv-focus=""
            style={{ "--progress": "var(--media-slider-fill)" } as React.CSSProperties}
          >
            <TimeSlider.Track>
              <TimeSlider.Fill />
            </TimeSlider.Track>
            <TimeSlider.Thumb className="filmPlayerSeekThumb" />
          </TimeSlider.Root>
          <div className="filmPlayerBar">
            <PlayButton data-tv-focus="">
              <FilmControlIcon name={playing ? "pause" : "play"} />
            </PlayButton>
            <MuteButton data-tv-focus="">
              <FilmControlIcon name={muted ? "muted" : "sound"} />
            </MuteButton>
            <span className="filmPlayerSpacer" />
            {hasCaptions && (
              <CaptionsButton data-tv-focus="">
                <FilmControlIcon name="captions" />
              </CaptionsButton>
            )}
            <button
              type="button"
              data-tv-focus=""
              aria-label={fullscreen ? "Exit full screen" : "Full screen"}
              onClick={toggleFullscreen}
            >
              <FilmControlIcon name={fullscreen ? "exit" : "fullscreen"} />
            </button>
          </div>
        </div>
      )}
    </VideoPlayer>
  );
}
