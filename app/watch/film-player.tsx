"use client";
import { useOpenJoin } from "../figma-layouts/visitor-navigation";
import "./film-player.css";
import { FilmPlayerSpinner } from "./film-player-spinner";
import { ZinzanOverlay, type ZinzanExperience } from "./zinzan-overlay";
import { FilmViewer } from "./film-viewer";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type VideoHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";

/**
 * Shared 16:9 film player for Watch and film pages. The video always fills the frame
 * (the source aspect ratio is preserved), in the page and in fullscreen. Signed HLS manifests come
 * from the playback endpoint only when the viewer presses Play; Safari plays HLS natively and
 * other browsers use hls.js.
 */
export type FilmPlayerProps = {
  comparison?: boolean;
  title: string;
  endpoint?: string;
  poster?: string;
  priorityPoster?: boolean;
  captionsEndpoint?: string;
  progressEndpoint?: string;
  className?: string;
  /** Shown over the poster until playback starts (e.g. title block on Watch). */
  overlay?: ReactNode;
  /** Use only when this player is mounted by an explicit Play/tile gesture. */
  startOnMount?: boolean;
  details?: ReactNode;
  controlsBelow?: boolean;
  zinzan?: ZinzanExperience;
  panelNodes?: Record<string, string>;
  dotNodes?: string[][];
  onZinzanView?: (view: "dots" | "detail" | "added" | "cart-error") => void;
};

type Phase = "idle" | "loading" | "ready" | "error";
const SEEK_SECONDS = 10;

type WebkitVideo = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
};
type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
};
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };

export async function resolveFilmSource(endpoint: string | undefined, signal: AbortSignal) {
  if (!endpoint) throw new Error("FILM_SOURCE_MISSING");
  const response = await fetch(endpoint, { cache: "no-store", credentials: "same-origin", signal });
  if (!response.ok) throw new Error("FILM_PLAYBACK_UNAVAILABLE");
  const body = (await response.json().catch(() => null)) as { manifestUrl?: unknown } | null;
  const manifestUrl = typeof body?.manifestUrl === "string" ? body.manifestUrl.trim() : "";
  if (!isHlsSource(manifestUrl) || !manifestUrl.startsWith("https://"))
    throw new Error("FILM_PLAYBACK_UNAVAILABLE");
  return manifestUrl;
}

export function isHlsSource(source: string) {
  try {
    return /\.m3u8$/i.test(new URL(source, "https://tngo.tv").pathname);
  } catch {
    return false;
  }
}

/**
 * Safari (macOS, iOS, iPadOS) plays HLS natively and best. Chromium now also answers "maybe" for
 * HLS but its native path does not play every manifest, so other browsers use hls.js (MSE).
 */
export function prefersNativeHls(
  element: Pick<HTMLVideoElement, "canPlayType">,
  userAgent = typeof navigator === "undefined" ? "" : navigator.userAgent,
) {
  const safari =
    /Safari\//.test(userAgent) && !/Chrome\/|Chromium\/|CriOS\/|Edg\/|Android/.test(userAgent);
  const appleMobile = /iPhone|iPad|iPod/.test(userAgent);
  return (safari || appleMobile) && element.canPlayType("application/vnd.apple.mpegurl") !== "";
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const h = Math.floor(whole / 3600),
    m = Math.floor((whole % 3600) / 60),
    s = whole % 60;
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

export function FilmControlIcon({
  name,
}: {
  name: "play" | "pause" | "sound" | "muted" | "captions" | "fullscreen" | "exit" | "back";
}) {
  const paths: Record<typeof name, ReactNode> = {
    play: <path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none" />,
    pause: (
      <>
        <rect x="6.5" y="5" width="3.5" height="14" rx="1" />
        <rect x="14" y="5" width="3.5" height="14" rx="1" />
      </>
    ),
    sound: (
      <>
        <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
        <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
      </>
    ),
    muted: (
      <>
        <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
        <path d="m16 9.5 5 5m0-5-5 5" />
      </>
    ),
    captions: (
      <>
        <rect x="3.5" y="6" width="17" height="12" rx="2" />
        <path d="M10.5 10.5a2 2 0 1 0 0 3M16.5 10.5a2 2 0 1 0 0 3" />
      </>
    ),
    fullscreen: <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />,
    exit: <path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" />,
    back: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  };
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function FilmPlayer(props: FilmPlayerProps) {
  if (!props.progressEndpoint) return <Player {...props} />;
  return (
    <FilmViewer.Consumer>
      {(signedIn) => (
        <Player {...props} progressEndpoint={signedIn ? props.progressEndpoint : undefined} />
      )}
    </FilmViewer.Consumer>
  );
}

function Player({
  comparison = false,
  title,
  endpoint,
  poster,
  priorityPoster = false,
  captionsEndpoint,
  progressEndpoint,
  className,
  overlay,
  details,
  controlsBelow = false,
  zinzan,
  onZinzanView,
  panelNodes,
  dotNodes,
  startOnMount = false,
}: FilmPlayerProps) {
  const openJoin = useOpenJoin();
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const destroy = useRef<(() => void) | null>(null);
  const controller = useRef<AbortController | null>(null);
  const resumeAt = useRef(0);
  const [candidate, setCandidate] = useState<{
    Player: typeof import("./videojs-film").VideojsFilm;
    source: string;
    attempt: number;
  } | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [hasCaptions, setHasCaptions] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const media = video.current;
    if (!progressEndpoint || !media) return;
    const abort = new AbortController();
    let lastSaved = 0;
    void fetch(progressEndpoint, { cache: "no-store", signal: abort.signal })
      .then(async (response) => {
        if (!response.ok) return;
        const saved = (await response.json()) as { positionMs: number };
        if (!abort.signal.aborted && media.currentTime === 0 && Number.isFinite(saved.positionMs)) {
          resumeAt.current = Math.max(0, saved.positionMs / 1000);
          if (media.readyState >= 1 && Number.isFinite(media.duration)) {
            media.currentTime = Math.min(resumeAt.current, media.duration);
            resumeAt.current = 0;
          }
        }
      })
      .catch(() => {});
    const save = () => {
      if (
        !Number.isFinite(media.duration) ||
        media.duration <= 0 ||
        !Number.isFinite(media.currentTime)
      )
        return;
      lastSaved = Date.now();
      void fetch(progressEndpoint, {
        method: "PUT",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          positionMs: Math.min(
            Math.round(media.currentTime * 1000),
            Math.round(media.duration * 1000),
          ),
          durationMs: Math.round(media.duration * 1000),
          occurredAt: new Date().toISOString(),
        }),
      }).catch(() => {});
    };
    const tick = () => {
      if (!media.paused && Date.now() - lastSaved >= 15000) save();
    };
    media.addEventListener("timeupdate", tick);
    media.addEventListener("pause", save);
    media.addEventListener("ended", save);
    window.addEventListener("pagehide", save);
    return () => {
      save();
      abort.abort();
      media.removeEventListener("timeupdate", tick);
      media.removeEventListener("pause", save);
      media.removeEventListener("ended", save);
      window.removeEventListener("pagehide", save);
    };
  }, [progressEndpoint, candidate]);

  const teardown = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    destroy.current?.();
    destroy.current = null;
  }, []);

  const start = useCallback(async () => {
    const element = video.current;
    if (openJoin) {
      openJoin();
      return;
    }
    if (!element) return;
    teardown();
    const abort = new AbortController();
    controller.current = abort;
    const hadFocus = Boolean(root.current?.contains(document.activeElement));
    setPhase("loading");
    if (hadFocus) root.current?.focus({ preventScroll: true });
    try {
      const source = await resolveFilmSource(endpoint, abort.signal);
      if (abort.signal.aborted) return;
      if (comparison) {
        const { VideojsFilm } = await import("./videojs-film");
        if (!abort.signal.aborted)
          setCandidate((previous) => ({
            Player: VideojsFilm,
            source,
            attempt: (previous?.attempt ?? 0) + 1,
          }));
        return;
      }
      if (prefersNativeHls(element)) {
        element.src = source;
      } else {
        const Hls = (await import("hls.js")).default;
        if (abort.signal.aborted) return;
        if (!Hls.isSupported()) {
          if (!element.canPlayType("application/vnd.apple.mpegurl"))
            throw new Error("FILM_HLS_UNSUPPORTED");
          element.src = source;
          await element.play().catch(() => {
            if (!abort.signal.aborted) setPhase("ready");
          });
          return;
        }
        const hls = new Hls({ capLevelToPlayerSize: true });
        destroy.current = () => hls.destroy();
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal && !abort.signal.aborted) setPhase("error");
        });
        hls.loadSource(source);
        hls.attachMedia(element);
      }
      await element.play().catch(() => {
        if (!abort.signal.aborted) setPhase("ready");
      });
    } catch {
      if (!abort.signal.aborted) setPhase("error");
    }
  }, [comparison, endpoint, teardown, openJoin]);

  useEffect(() => {
    if (!startOnMount) return;
    const frame = requestAnimationFrame(() => void start());
    return () => cancelAnimationFrame(frame);
  }, [startOnMount, start]);

  useEffect(
    () => () => {
      teardown();
      const element = video.current;
      if (element) {
        element.removeAttribute("src");
        element.load();
      }
    },
    [teardown],
  );

  useEffect(() => {
    const onChange = () => {
      const doc = document as WebkitDocument;
      setFullscreen(
        Boolean(
          root.current && (doc.fullscreenElement ?? doc.webkitFullscreenElement) === root.current,
        ),
      );
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  const toggle = () => {
    if (openJoin) {
      openJoin();
      return;
    }
    const element = video.current;
    if (!element) return;
    if (phase === "idle" || phase === "error") {
      void start();
      return;
    }
    if (element.paused) void element.play().catch(() => {});
    else element.pause();
  };
  const seekBy = (delta: number) => {
    const element = video.current;
    if (!element || phase !== "ready" || !Number.isFinite(element.duration)) return;
    element.currentTime = Math.max(0, Math.min(element.duration, element.currentTime + delta));
  };
  const toggleMute = () => {
    const element = video.current;
    if (element) {
      element.muted = !element.muted;
      setMuted(element.muted);
    }
  };
  const toggleCaptions = () => {
    const tracks = video.current?.textTracks;
    if (!tracks?.length) return;
    const next = !captionsOn;
    for (const track of Array.from(tracks)) track.mode = next ? "showing" : "hidden";
    setCaptionsOn(next);
  };
  const exitFullscreen = () => {
    const doc = document as WebkitDocument;
    if (doc.fullscreenElement) void doc.exitFullscreen().catch(() => {});
    else doc.webkitExitFullscreen?.();
  };
  const toggleFullscreen = () => {
    const element = root.current as WebkitElement | null;
    const media = video.current as WebkitVideo | null;
    if (!element) return;
    if (fullscreen) {
      exitFullscreen();
      return;
    }
    if (element.requestFullscreen)
      void element.requestFullscreen().catch(() => media?.webkitEnterFullscreen?.());
    else if (element.webkitRequestFullscreen) element.webkitRequestFullscreen();
    else media?.webkitEnterFullscreen?.();
  };
  const retry = () => {
    resumeAt.current = video.current?.currentTime ?? resumeAt.current;
    void start();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const onControl = target !== root.current && target.closest('button, input, [role="slider"]');
    const key = event.key;
    if (
      (key === "Escape" || key === "Backspace" || key === "GoBack" || key === "BrowserBack") &&
      fullscreen
    ) {
      event.preventDefault();
      exitFullscreen();
      return;
    }
    if (
      onControl &&
      !(target instanceof HTMLInputElement && (key === "ArrowLeft" || key === "ArrowRight"))
    )
      return;
    if (key === "Enter" || key === " " || key === "MediaPlayPause") {
      event.preventDefault();
      toggle();
    } else if ((key === "ArrowRight" || key === "MediaFastForward") && phase === "ready") {
      event.preventDefault();
      seekBy(SEEK_SECONDS);
    } else if ((key === "ArrowLeft" || key === "MediaRewind") && phase === "ready") {
      event.preventDefault();
      seekBy(-SEEK_SECONDS);
    } else if (key === "f" || key === "F") {
      event.preventDefault();
      toggleFullscreen();
    } else if (key === "m" || key === "M") {
      event.preventDefault();
      toggleMute();
    }
  };

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const changed = () => setHasCaptions(element.textTracks.length > 0);
    element.textTracks.addEventListener("addtrack", changed);
    return () => element.textTracks.removeEventListener("addtrack", changed);
  }, [candidate]);

  useEffect(() => {
    const landscape = window.matchMedia(
      "(orientation: landscape) and (max-height: 600px) and (pointer: coarse)",
    );
    const rotate = () => {
      if (!landscape.matches || !playing || document.fullscreenElement) return;
      const media = video.current as WebkitVideo | null;
      const element = root.current;
      if (element?.requestFullscreen)
        void element.requestFullscreen().catch(() => media?.webkitEnterFullscreen?.());
      else media?.webkitEnterFullscreen?.();
    };
    landscape.addEventListener("change", rotate);
    rotate();
    return () => landscape.removeEventListener("change", rotate);
  }, [playing]);

  const showControls = phase === "ready" || (phase === "loading" && time > 0);
  const mediaProps: VideoHTMLAttributes<HTMLVideoElement> = {
    className: "filmPlayerVideo",
    poster,
    playsInline: true,
    preload: "none",
    crossOrigin: captionsEndpoint ? "anonymous" : undefined,
    children: captionsEndpoint ? (
      <track kind="captions" src={captionsEndpoint} srcLang="und" label="Captions" />
    ) : null,
    onClick: phase === "ready" ? toggle : undefined,
    onLoadedMetadata: () => {
      const element = video.current;
      if (!element) return;
      setDuration(Number.isFinite(element.duration) ? element.duration : 0);
      setHasCaptions(element.textTracks.length > 0);
      for (const track of Array.from(element.textTracks)) track.mode = "hidden";
      if (resumeAt.current > 0 && Number.isFinite(element.duration))
        element.currentTime = Math.min(resumeAt.current, element.duration);
      resumeAt.current = 0;
    },
    onPlaying: () => {
      setPhase("ready");
      setPlaying(true);
      if (!root.current?.contains(document.activeElement))
        root.current?.focus({ preventScroll: true });
    },
    onPause: () => setPlaying(false),
    onWaiting: () => {
      if (phase === "ready" && !video.current?.paused) setPhase("loading");
    },
    onCanPlay: () => {
      if (phase === "loading") setPhase("ready");
    },
    onTimeUpdate: () => setTime(video.current?.currentTime ?? 0),
    onDurationChange: () => {
      const d = video.current?.duration;
      setDuration(d && Number.isFinite(d) ? d : 0);
    },
    onVolumeChange: () => setMuted(Boolean(video.current?.muted)),
    onEnded: () => setPlaying(false),
    onError: () => {
      if (phase !== "idle") setPhase("error");
    },
  };
  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  return (
    <>
      {priorityPoster && poster && (
        <link rel="preload" as="image" href={poster} fetchPriority="high" />
      )}
      <div
        ref={root}
        className={`filmPlayer${className ? ` ${className}` : ""}`}
        data-engine={candidate ? "videojs" : "native"}
        data-phase={phase}
        data-playing={playing ? "true" : "false"}
        data-fullscreen={fullscreen ? "true" : "false"}
        role="region"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <span className="filmPlayerBadge" aria-hidden="true">
          ▶ VIDEO
        </span>
        {!poster ? (
          <img
            className="filmPlayerEmptyMark"
            src="/branding/tngo-icon.png"
            srcSet="/branding/tngo-icon.png 1x"
            loading="lazy"
            alt=""
            width="32"
            height="32"
          />
        ) : null}
        {candidate ? (
          <candidate.Player
            key={candidate.attempt}
            source={candidate.source}
            videoRef={video}
            mediaProps={mediaProps}
            playing={playing}
            muted={muted}
            hasCaptions={hasCaptions}
            fullscreen={fullscreen}
            toggleFullscreen={toggleFullscreen}
            showControls={showControls}
          />
        ) : (
          <video ref={video} {...mediaProps} />
        )}
        {phase === "ready" && zinzan?.moments.length ? (
          <ZinzanOverlay
            panelNodes={panelNodes}
            dotNodes={dotNodes}
            onView={onZinzanView}
            experience={zinzan}
            mediaRef={video}
          />
        ) : null}
        {fullscreen ? (
          <button
            type="button"
            className="filmPlayerBack"
            data-tv-focus=""
            aria-label="Back"
            onClick={exitFullscreen}
          >
            <FilmControlIcon name="back" />
          </button>
        ) : null}
        {phase === "idle" && !controlsBelow ? (
          <div className="filmPlayerIdle">
            {overlay}
            <button
              type="button"
              data-member-action="play"
              className="filmPlayerStart"
              onClick={toggle}
              data-tv-focus=""
            >
              <FilmControlIcon name="play" />
              Play
            </button>
          </div>
        ) : null}
        {phase === "loading" ? <FilmPlayerSpinner label={title} playing /> : null}
        {phase === "error" ? (
          <button type="button" className="filmPlayerRetry" onClick={retry} data-tv-focus="">
            Retry
          </button>
        ) : null}
        {showControls && !candidate ? (
          <div className="filmPlayerControls">
            <input
              data-tv-focus=""
              className="filmPlayerScrubber"
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(time, duration || 0)}
              aria-label="Seek"
              aria-valuetext={`${formatTime(time)} / ${formatTime(duration)}`}
              style={{ ["--progress" as string]: `${progress}%` }}
              onChange={(event) => {
                const element = video.current;
                if (element) element.currentTime = Number(event.currentTarget.value);
              }}
            />
            <div className="filmPlayerBar">
              <button
                type="button"
                data-tv-focus=""
                data-member-action="play"
                aria-label={playing ? "Pause" : "Play"}
                onClick={toggle}
              >
                <FilmControlIcon name={playing ? "pause" : "play"} />
              </button>
              <button
                type="button"
                data-tv-focus=""
                aria-label={muted ? "Unmute" : "Mute"}
                aria-pressed={muted}
                onClick={toggleMute}
              >
                <FilmControlIcon name={muted ? "muted" : "sound"} />
              </button>
              <span className="filmPlayerSpacer" />
              {hasCaptions ? (
                <button
                  type="button"
                  data-tv-focus=""
                  aria-label="Captions"
                  aria-pressed={captionsOn}
                  onClick={toggleCaptions}
                >
                  <FilmControlIcon name="captions" />
                </button>
              ) : null}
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
        ) : null}
      </div>
      {details}
      {controlsBelow ? (
        <div className="wxExternalControls" aria-label="Player controls">
          <button
            type="button"
            data-member-action="play"
            onClick={toggle}
            aria-label={playing ? "Pause" : "Play"}
            data-tv-focus=""
          >
            <FilmControlIcon name={playing ? "pause" : "play"} />
          </button>
          <button
            type="button"
            onClick={toggleCaptions}
            aria-pressed={captionsOn}
            disabled={!hasCaptions && !captionsEndpoint}
            data-tv-focus=""
          >
            Captions
          </button>
          <button type="button" onClick={toggleFullscreen} data-tv-focus="">
            Full screen
          </button>
        </div>
      ) : null}
    </>
  );
}
