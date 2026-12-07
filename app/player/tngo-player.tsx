"use client";
import { Suspense, lazy, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  tngoPlayerPolicy,
  tngoPlayerSource,
  type TngoPlayerMode,
  type TngoPlayerSource,
} from "../../lib/domain/tngo-player";
import {
  FREE_REFUSAL_MESSAGES,
  isFreeRefusal,
  type FreeRefusal,
} from "../../lib/domain/free-viewing";
import { runTurnstile } from "../turnstile-field";
import { useWatchHeartbeat } from "./use-watch-heartbeat";
import "./tngo-player.css";

const TngoPlayerStage = lazy(() => import("./tngo-player-stage"));

export type TngoPlayerProps = {
  mode: TngoPlayerMode;
  title: string;
  /** TNGO playback endpoint, asked for a signed manifest only when the viewer presses Play. */
  endpoint?: string;
  /** A manifest already signed on the server (embeds). Used instead of `endpoint`. */
  manifestUrl?: string;
  poster?: string;
  priorityPoster?: boolean;
  captionsEndpoint?: string;
  /** Authenticated watch-time endpoint. Ignored by modes that do not report watch time. */
  heartbeatEndpoint?: string;
  /** Switches on Mux Data playback-quality monitoring where the mode allows it. Off by default. */
  qualityMonitoring?: boolean;
  /** Shown over the poster before playback (e.g. the Watch title block). */
  overlay?: ReactNode;
  /** Start as soon as the player mounts. Only for players mounted by a Play or tile gesture. */
  startOnMount?: boolean;
  /**
   * Called when the viewer asks to play. Return true to take over the request instead (for
   * example to open the membership prompt for a visitor); no playback is requested then.
   */
  interceptPlay?: () => boolean;
  /**
   * Zin.Zan product pins, drawn over the video inside the player once its media element exists.
   * Off unless the page passes both this slot and `productPinsEnabled`, and never in private
   * previews.
   */
  productPins?: (media: HTMLVideoElement) => ReactNode;
  productPinsEnabled?: boolean;
  onPhaseChange?: (phase: TngoPlayerPhase) => void;
  className?: string;
};

export type TngoPlayerPhase = "idle" | "loading" | "playing" | "locked" | "error";

/** The playback endpoint declined under the free-tier rules (limit, region, network, members). */
export class PlayerRefusal extends Error {
  constructor(readonly code: FreeRefusal) {
    super(code);
    this.name = "PlayerRefusal";
  }
}

/** The Turnstile action the server expects for a free play. */
const FREE_PLAY_ACTION = "free_play";

/** Asks a TNGO playback endpoint for a signed manifest. Nothing is cached or stored. */
export async function resolvePlayerSource(
  endpoint: string | undefined,
  signal: AbortSignal,
  humanCheck?: string | null,
): Promise<TngoPlayerSource> {
  if (!endpoint) throw new Error("PLAYER_SOURCE_MISSING");
  const response = await fetch(endpoint, {
    cache: "no-store",
    credentials: "same-origin",
    signal,
    ...(humanCheck ? { headers: { "cf-turnstile-response": humanCheck } } : {}),
  });
  if (!response.ok) {
    const failure = (await response.json().catch(() => null)) as { error?: unknown } | null;
    if (isFreeRefusal(failure?.error)) throw new PlayerRefusal(failure.error);
    // The route gate's answers for members-only media read the same to the viewer.
    if (failure?.error === "AUTHENTICATION_REQUIRED" || failure?.error === "MEMBERSHIP_REQUIRED")
      throw new PlayerRefusal("MEMBERS_ONLY");
    throw new Error("PLAYER_PLAYBACK_UNAVAILABLE");
  }
  const body = (await response.json().catch(() => null)) as { manifestUrl?: unknown } | null;
  const source = tngoPlayerSource(body?.manifestUrl);
  if (!source) throw new Error("PLAYER_PLAYBACK_UNAVAILABLE");
  return source;
}

/**
 * TNGO's one video player, built on Video.js v10 and Mux (hls.js engine for on-demand and live).
 * Before Play it renders only the poster and a Play button, so no manifest, token or player engine
 * is fetched until the viewer asks for the video.
 */
export function TngoPlayer({
  mode,
  title,
  endpoint,
  manifestUrl,
  poster,
  priorityPoster = false,
  captionsEndpoint,
  heartbeatEndpoint,
  qualityMonitoring = false,
  overlay,
  startOnMount = false,
  interceptPlay,
  productPins,
  productPinsEnabled = false,
  onPhaseChange,
  className,
}: TngoPlayerProps) {
  const policy = tngoPlayerPolicy(mode);
  const controller = useRef<AbortController | null>(null);
  const [phase, setPhaseState] = useState<TngoPlayerPhase>("idle");
  const [refusal, setRefusal] = useState<FreeRefusal | null>(null);
  const checkNode = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<TngoPlayerSource | null>(null);
  const [media, setMedia] = useState<HTMLVideoElement | null>(null);
  const onMedia = useCallback((element: HTMLVideoElement | null) => setMedia(element), []);
  const setPhase = useCallback(
    (next: TngoPlayerPhase) => {
      setPhaseState(next);
      onPhaseChange?.(next);
    },
    [onPhaseChange],
  );

  const start = useCallback(async () => {
    if (interceptPlay?.()) return;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setSource(null);
    setRefusal(null);
    setPhase("loading");
    try {
      let resolved: TngoPlayerSource | null;
      if (manifestUrl) resolved = tngoPlayerSource(manifestUrl);
      else {
        try {
          resolved = await resolvePlayerSource(endpoint, abort.signal);
        } catch (reason) {
          // A free play may first need the invisible human check; it runs once, then retries.
          if (!(reason instanceof PlayerRefusal && reason.code === "FREE_CHECK_REQUIRED"))
            throw reason;
          const node = checkNode.current;
          const token = node ? await runTurnstile(node, FREE_PLAY_ACTION, abort.signal) : null;
          if (!token) throw reason;
          resolved = await resolvePlayerSource(endpoint, abort.signal, token);
        }
      }
      if (abort.signal.aborted) return;
      if (!resolved) throw new Error("PLAYER_PLAYBACK_UNAVAILABLE");
      setSource(resolved);
      setPhase("playing");
    } catch (reason) {
      if (abort.signal.aborted) return;
      if (reason instanceof PlayerRefusal) {
        setRefusal(reason.code);
        setPhase("locked");
      } else setPhase("error");
    }
  }, [endpoint, manifestUrl, interceptPlay, setPhase]);

  useEffect(() => {
    if (!startOnMount) return;
    const frame = requestAnimationFrame(() => void start());
    return () => cancelAnimationFrame(frame);
  }, [startOnMount, start]);

  useEffect(() => () => controller.current?.abort(), []);

  useWatchHeartbeat(policy.heartbeats ? heartbeatEndpoint : undefined, media, {
    resume: policy.resume,
    live: policy.preset === "live-video",
  });

  const failed = useCallback(() => {
    setSource(null);
    setPhase("error");
  }, [setPhase]);

  const pins =
    media && policy.productPins && productPinsEnabled && productPins ? productPins(media) : null;

  return (
    <div
      className={`tngoPlayer${className ? ` ${className}` : ""}`}
      data-mode={mode}
      data-phase={phase}
      role="region"
      aria-label={title}
    >
      {priorityPoster && poster ? (
        <link rel="preload" as="image" href={poster} fetchPriority="high" />
      ) : null}
      {phase === "playing" && source ? (
        <Suspense fallback={<PlayerPoster poster={poster} busy />}>
          <TngoPlayerStage
            title={title}
            poster={poster}
            source={source}
            policy={policy}
            captionsEndpoint={captionsEndpoint}
            qualityMonitoring={qualityMonitoring}
            onMedia={onMedia}
            onFailed={failed}
          >
            {pins}
          </TngoPlayerStage>
        </Suspense>
      ) : (
        <>
          <PlayerPoster poster={poster} busy={phase === "loading"} />
          {phase === "idle" ? (
            <div className="tngoPlayerIdle">
              {overlay}
              <button
                type="button"
                className="tngoPlayerStart"
                data-tv-focus=""
                onClick={() => void start()}
              >
                <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
                  <path d="M8 5.5v13l10-6.5z" fill="currentColor" />
                </svg>
                Play
              </button>
            </div>
          ) : null}
          {phase === "loading" ? <div ref={checkNode} className="tngoPlayerCheck" /> : null}
          {phase === "locked" && refusal ? (
            <div className="tngoPlayerLocked" role="status">
              <p>{FREE_REFUSAL_MESSAGES[refusal]}</p>
              <nav>
                <a href="/sign-up" className="tngoPlayerStart">
                  Join TNGO
                </a>
                <a href="/sign-in">Sign in</a>
              </nav>
            </div>
          ) : null}
          {phase === "error" ? (
            <button
              type="button"
              className="tngoPlayerRetry"
              data-tv-focus=""
              onClick={() => void start()}
            >
              Retry
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

function PlayerPoster({ poster, busy }: { poster?: string; busy: boolean }) {
  return (
    <div className="tngoPlayerPoster" aria-busy={busy || undefined}>
      {poster ? (
        <img src={poster} alt="" decoding="async" />
      ) : (
        <img
          className="tngoPlayerMark"
          src="/branding/tngo-icon.png"
          alt=""
          width="32"
          height="32"
        />
      )}
      {busy ? <span className="tngoPlayerSpinner" aria-hidden="true" /> : null}
    </div>
  );
}
