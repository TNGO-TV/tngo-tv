/**
 * TngoPlayer rules shared by the browser player and its tests. Every TNGO video surface plays
 * through one Video.js v10 player in exactly one of these modes; the mode alone decides what the
 * player may do, so a page cannot switch on watch-time reporting or quality monitoring for a
 * private preview by passing the wrong props.
 */
export const TNGO_PLAYER_MODES = ["film", "live", "embed", "private_preview"] as const;
export type TngoPlayerMode = (typeof TNGO_PLAYER_MODES)[number];

export type TngoPlayerPolicy = {
  /** Video.js preset: on-demand controls or live controls (live edge, no timeline). */
  preset: "video" | "live-video";
  /** Watch-time heartbeats to TNGO's own authenticated backend. */
  heartbeats: boolean;
  /** Restore the viewer's saved position (on-demand films only). */
  resume: boolean;
  /** Mux Data may be switched on by the page (playback quality only, never watch time). */
  qualityMonitoring: boolean;
  /** Zin.Zan product pin slot may render (each page still passes it explicitly). */
  productPins: boolean;
  /** A free viewer's full film may open with TNGO's one pre-roll (members never see one). */
  prerolls: boolean;
};

const POLICIES: Record<TngoPlayerMode, TngoPlayerPolicy> = {
  film: {
    preset: "video",
    heartbeats: true,
    resume: true,
    qualityMonitoring: true,
    productPins: true,
    prerolls: true,
  },
  live: {
    preset: "live-video",
    heartbeats: true,
    resume: false,
    qualityMonitoring: true,
    productPins: true,
    prerolls: false,
  },
  // Embeds run on other sites without a TNGO session, so nothing is reported to TNGO's backend.
  embed: {
    preset: "video",
    heartbeats: false,
    resume: false,
    qualityMonitoring: true,
    productPins: true,
    prerolls: false,
  },
  // Unreleased media seen by its owner or a reviewer: no viewer reporting of any kind.
  private_preview: {
    preset: "video",
    heartbeats: false,
    resume: false,
    qualityMonitoring: false,
    productPins: false,
    prerolls: false,
  },
};

export function isTngoPlayerMode(value: unknown): value is TngoPlayerMode {
  return typeof value === "string" && (TNGO_PLAYER_MODES as readonly string[]).includes(value);
}

export function tngoPlayerPolicy(mode: TngoPlayerMode): TngoPlayerPolicy {
  if (!isTngoPlayerMode(mode)) throw new Error("TNGO_PLAYER_MODE_INVALID");
  return POLICIES[mode];
}

const MUX_PLAYBACK_ID = /^[A-Za-z0-9]{10,80}$/;
const JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** A source the player can load: a signed Mux playback, or (until Stream is removed) an HLS URL. */
export type TngoPlayerSource =
  { kind: "mux"; playbackId: string; token: string } | { kind: "hls"; src: string };

/**
 * Turns a manifest URL from a TNGO playback endpoint into a player source. Only HTTPS HLS
 * manifests are accepted. A signed Mux manifest becomes a structured Mux source so Video.js can
 * report the playback id to Mux Data and never derives unsigned poster or storyboard URLs.
 */
export function tngoPlayerSource(manifestUrl: unknown): TngoPlayerSource | null {
  if (typeof manifestUrl !== "string") return null;
  let url: URL;
  try {
    url = new URL(manifestUrl.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!/\.m3u8$/i.test(url.pathname)) return null;
  if (url.hostname === "stream.mux.com") {
    const playbackId = url.pathname.slice(1, -".m3u8".length);
    const token = url.searchParams.get("token") ?? "";
    if (!MUX_PLAYBACK_ID.test(playbackId) || !JWT.test(token)) return null;
    return { kind: "mux", playbackId, token };
  }
  return { kind: "hls", src: url.toString() };
}

/** Seconds between watch-time heartbeats while media is playing. */
export const HEARTBEAT_SECONDS = 15;
