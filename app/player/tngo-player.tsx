"use client";
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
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
import { TngoSponsorReads } from "./tngo-sponsor-reads";
import { storedSponsorReads, type SponsorRead } from "../../lib/domain/sponsor-reads";
import "./tngo-player.css";

const TngoPlayerStage = lazy(() => import("./tngo-player-stage"));
const TngoPrerollStage = lazy(() => import("./tngo-preroll-stage"));

export type TngoPlayerProps = {
  mode: TngoPlayerMode;
  title: string;
  /** TNGO playback endpoint, asked for a signed manifest only when the viewer presses Play. */
  endpoint?: string;
  /** POST for endpoints that issue private playback behind a same-origin check. */
  endpointMethod?: "GET" | "POST";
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
  /**
   * Receives the video element once it plays and null when it goes. Pages that keep their own
   * records (Academy resume, TV progress, product events) listen to the element here; the player
   * stays the only place a video is attached.
   */
  onMedia?: (media: HTMLVideoElement | null) => void;
  className?: string;
  /** Page-level CSS custom properties, e.g. a Story's crop window. */
  style?: CSSProperties;
};

export type TngoPlayerPhase = "idle" | "loading" | "preroll" | "playing" | "locked" | "error";

/** The one spot a free viewer sees before a full film (served by TNGO, never an ad network). */
export type TngoPreroll = {
  ticket: string;
  kind: "sponsor" | "house";
  label: string;
  advertiserName: string;
  ctaLabel: string | null;
  destinationUrl: string | null;
  source: TngoPlayerSource;
  skipAfterSeconds: number;
};

/** Asks for the pre-roll before a free film. Any failure means no pre-roll, never no film. */
export async function resolvePreroll(
  film: string,
  signal: AbortSignal,
): Promise<TngoPreroll | null> {
  try {
    const response = await fetch(`/api/v1/prerolls?film=${encodeURIComponent(film)}`, {
      cache: "no-store",
      credentials: "same-origin",
      signal,
    });
    if (!response.ok) return null;
    const body = (await response.json().catch(() => null)) as {
      preroll?: (Omit<TngoPreroll, "source"> & { manifestUrl?: unknown }) | null;
    } | null;
    const spot = body?.preroll;
    const source = tngoPlayerSource(spot?.manifestUrl);
    if (!spot || !source || source.kind !== "mux" || !/^[A-Za-z0-9_-]{32}$/.test(spot.ticket))
      return null;
    return {
      ticket: spot.ticket,
      kind: spot.kind === "sponsor" ? "sponsor" : "house",
      label: String(spot.label),
      advertiserName: String(spot.advertiserName),
      ctaLabel: typeof spot.ctaLabel === "string" ? spot.ctaLabel : null,
      destinationUrl: typeof spot.destinationUrl === "string" ? spot.destinationUrl : null,
      source,
      skipAfterSeconds: Math.max(0, Math.min(60, Number(spot.skipAfterSeconds) || 0)),
    };
  } catch {
    return null;
  }
}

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
  method: "GET" | "POST" = "GET",
): Promise<TngoPlayerSource> {
  return (await resolvePlayback(endpoint, signal, humanCheck, method)).source;
}

/** What a playback endpoint grants: the source, the viewer's tier and the film's sponsor reads. */
export type ResolvedPlayback = {
  source: TngoPlayerSource;
  /** For a free viewer's full film, the film to ask a pre-roll for. */
  prerollFor: string | null;
  /** "member" may skip sponsor reads; "free" may not. */
  tier: "member" | "free";
  sponsorReads: SponsorRead[];
};

/** The signed manifest and, for a free viewer's full film, the film to ask a pre-roll for. */
export async function resolvePlayback(
  endpoint: string | undefined,
  signal: AbortSignal,
  humanCheck?: string | null,
  method: "GET" | "POST" = "GET",
): Promise<ResolvedPlayback> {
  if (!endpoint) throw new Error("PLAYER_SOURCE_MISSING");
  const response = await fetch(endpoint, {
    method,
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
  const body = (await response.json().catch(() => null)) as {
    manifestUrl?: unknown;
    prerollFor?: unknown;
    tier?: unknown;
    sponsorReads?: unknown;
  } | null;
  const source = tngoPlayerSource(body?.manifestUrl);
  if (!source) throw new Error("PLAYER_PLAYBACK_UNAVAILABLE");
  return {
    source,
    prerollFor: typeof body?.prerollFor === "string" ? body.prerollFor : null,
    // Only an explicit member grant may skip; anything else is treated as free.
    tier: body?.tier === "member" ? "member" : "free",
    sponsorReads: storedSponsorReads(body?.sponsorReads),
  };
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
  endpointMethod = "GET",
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
  onMedia: onMediaElement,
  className,
  style,
}: TngoPlayerProps) {
  const policy = tngoPlayerPolicy(mode);
  const controller = useRef<AbortController | null>(null);
  const [phase, setPhaseState] = useState<TngoPlayerPhase>("idle");
  const [refusal, setRefusal] = useState<FreeRefusal | null>(null);
  const [preroll, setPreroll] = useState<TngoPreroll | null>(null);
  const checkNode = useRef<HTMLDivElement>(null);
  const [source, setSource] = useState<TngoPlayerSource | null>(null);
  const [media, setMedia] = useState<HTMLVideoElement | null>(null);
  const [granted, setGranted] = useState<Pick<ResolvedPlayback, "tier" | "sponsorReads">>({
    tier: "free",
    sponsorReads: [],
  });
  const onMedia = useCallback(
    (element: HTMLVideoElement | null) => {
      setMedia(element);
      onMediaElement?.(element);
    },
    [onMediaElement],
  );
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
    setPreroll(null);
    setPhase("loading");
    try {
      let resolved: TngoPlayerSource | null;
      let prerollFor: string | null = null;
      let grant: Pick<ResolvedPlayback, "tier" | "sponsorReads"> = {
        tier: "free",
        sponsorReads: [],
      };
      if (manifestUrl) resolved = tngoPlayerSource(manifestUrl);
      else {
        try {
          const playback = await resolvePlayback(endpoint, abort.signal, null, endpointMethod);
          ({ source: resolved, prerollFor } = playback);
          grant = playback;
        } catch (reason) {
          // A free play may first need the invisible human check; it runs once, then retries.
          if (!(reason instanceof PlayerRefusal && reason.code === "FREE_CHECK_REQUIRED"))
            throw reason;
          const node = checkNode.current;
          const token = node ? await runTurnstile(node, FREE_PLAY_ACTION, abort.signal) : null;
          if (!token) throw reason;
          const playback = await resolvePlayback(endpoint, abort.signal, token, endpointMethod);
          ({ source: resolved, prerollFor } = playback);
          grant = playback;
        }
      }
      if (abort.signal.aborted) return;
      if (!resolved) throw new Error("PLAYER_PLAYBACK_UNAVAILABLE");
      // Free full films get one pre-roll; members, trailers and embeds never do.
      const spot =
        prerollFor && policy.prerolls ? await resolvePreroll(prerollFor, abort.signal) : null;
      if (abort.signal.aborted) return;
      setSource(resolved);
      setGranted({ tier: grant.tier, sponsorReads: grant.sponsorReads });
      setPreroll(spot);
      setPhase(spot ? "preroll" : "playing");
    } catch (reason) {
      if (abort.signal.aborted) return;
      if (reason instanceof PlayerRefusal) {
        setRefusal(reason.code);
        setPhase("locked");
      } else setPhase("error");
    }
  }, [endpoint, endpointMethod, manifestUrl, interceptPlay, setPhase, policy.prerolls]);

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
      style={style}
    >
      {priorityPoster && poster ? (
        <link rel="preload" as="image" href={poster} fetchPriority="high" />
      ) : null}
      {phase === "preroll" && preroll ? (
        <Suspense fallback={<PlayerPoster poster={poster} busy />}>
          <TngoPrerollStage preroll={preroll} onDone={() => setPhase("playing")} />
        </Suspense>
      ) : phase === "playing" && source ? (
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
            {media && granted.sponsorReads.length ? (
              <TngoSponsorReads
                media={media}
                reads={granted.sponsorReads}
                canSkip={granted.tier === "member"}
              />
            ) : null}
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
