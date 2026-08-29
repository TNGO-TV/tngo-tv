"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { KeyboardEvent, useEffect, useRef, useState } from "react";

type Activation = {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  verificationUriComplete: string;
  expiresIn: number;
  interval: number;
  qrDataUrl: string;
};

type CatalogItem = {
  id: string;
  title: string;
  programmeTitle: string;
  synopsis: string;
  channelName: string;
  classification: string;
  disclosure: string;
  durationSeconds: number;
  resumePositionSeconds: number;
  completed: boolean;
};

type CatalogRail = { id: string; title: string; items: CatalogItem[] };
type Catalog = { generatedAt: string; rails: CatalogRail[] };
type PlaybackSession = {
  sessionId: string;
  manifestUrl: string;
  protocol: "mp4" | "hls" | "dash";
  captions: Array<{ language: string; label: string; url: string }>;
  expiresAt: string;
};

function randomBearer() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, milliseconds);
    signal.addEventListener("abort", () => {
      window.clearTimeout(timer);
      reject(new DOMException("Activation cancelled", "AbortError"));
    }, { once: true });
  });
}

function label(value: string) {
  if (value === "manufacturer_published") return "official brand channel";
  return value.replaceAll("_", " ");
}

function duration(value: number) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export default function TelevisionPage() {
  const tokenRef = useRef("");
  const startedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lastProgressRef = useRef(0);
  const [phase, setPhase] = useState<"starting" | "waiting" | "ready" | "error" | "expired">("starting");
  const [activation, setActivation] = useState<Activation | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [nowPlaying, setNowPlaying] = useState<{ item: CatalogItem; session: PlaybackSession } | null>(null);
  const [message, setMessage] = useState("Creating a private television credential…");

  const viewerFetch = async (path: string, init: RequestInit = {}) => {
    const token = tokenRef.current;
    if (!token) throw new Error("This television has not been approved.");
    return fetch(path, {
      ...init,
      headers: {
        ...init.headers,
        authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });
  };

  const loadCatalog = async () => {
    const response = await viewerFetch("/api/v1/catalog/home");
    const payload = (await response.json()) as Catalog & { message?: string };
    if (!response.ok) throw new Error(payload.message ?? "The catalogue could not be loaded.");
    setCatalog(payload);
    setPhase("ready");
    setMessage("Television approved. Private catalogue loaded.");
    window.setTimeout(() => {
      document.querySelector<HTMLElement>("[data-tv-card]")?.focus();
    }, 80);
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    const controller = new AbortController();

    const begin = async () => {
      await Promise.resolve();
      const bearer = randomBearer();
      tokenRef.current = bearer;
      const deviceId = `web_tv_${crypto.randomUUID()}`;
      const response = await fetch("/api/v1/device-authorizations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          deviceId,
          platform: "web_tv",
          deviceName: "TNGO Living-room Test",
          deviceTokenHash: await sha256(bearer),
        }),
        signal: controller.signal,
      });
      const payload = (await response.json()) as Omit<Activation, "qrDataUrl"> & { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Television activation could not start.");
      const qrDataUrl = await QRCode.toDataURL(payload.verificationUriComplete, {
        width: 360,
        margin: 2,
        color: { dark: "#080b09", light: "#ffffff" },
        errorCorrectionLevel: "M",
      });
      const nextActivation = { ...payload, qrDataUrl };
      setActivation(nextActivation);
      setPhase("waiting");
      setMessage("Waiting for owner approval…");

      let intervalSeconds = payload.interval;
      while (!controller.signal.aborted) {
        await wait(intervalSeconds * 1000, controller.signal);
        const pollResponse = await fetch(
          `/api/v1/device-authorizations/${encodeURIComponent(payload.deviceCode)}`,
          { cache: "no-store", signal: controller.signal },
        );
        const poll = (await pollResponse.json()) as {
          status?: string;
          interval?: number;
          message?: string;
        };
        if (pollResponse.status === 429) {
          intervalSeconds = Math.max(intervalSeconds, poll.interval ?? intervalSeconds + 2);
          continue;
        }
        if (poll.status === "approved") {
          await loadCatalog();
          return;
        }
        if (poll.status === "expired" || pollResponse.status === 410) {
          setPhase("expired");
          setMessage("The television code expired. Reload to create another.");
          return;
        }
        if (!pollResponse.ok) throw new Error(poll.message ?? "Television approval could not be checked.");
        intervalSeconds = poll.interval ?? intervalSeconds;
      }
    };

    void begin().catch((reason: unknown) => {
      if (reason instanceof DOMException && reason.name === "AbortError") return;
      setPhase("error");
      setMessage(reason instanceof Error ? reason.message : "Television activation failed.");
    });
    return () => controller.abort();
    // This is intentionally a one-time in-memory television activation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const play = async (item: CatalogItem) => {
    setMessage(`Authorising ${item.title}…`);
    try {
      const response = await viewerFetch("/api/v1/playback-sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ episodeId: item.id }),
      });
      const payload = (await response.json()) as PlaybackSession & { message?: string };
      if (!response.ok) throw new Error(payload.message ?? "Playback could not be authorised.");
      lastProgressRef.current = item.resumePositionSeconds;
      setNowPlaying({ item, session: payload });
      setMessage(`Playing ${item.title}`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Playback could not start.");
    }
  };

  const sendProgress = async (completed = false) => {
    const video = videoRef.current;
    if (!video || !nowPlaying) return;
    const positionSeconds = completed ? video.duration || video.currentTime : video.currentTime;
    if (!completed && Math.abs(positionSeconds - lastProgressRef.current) < 4) return;
    lastProgressRef.current = positionSeconds;
    try {
      await viewerFetch("/api/v1/progress", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          eventId: crypto.randomUUID(),
          episodeId: nowPlaying.item.id,
          positionSeconds,
          durationSeconds: Number.isFinite(video.duration) ? video.duration : nowPlaying.item.durationSeconds,
          completed,
          occurredAt: new Date().toISOString(),
        }),
      });
    } catch {
      // Playback remains available if a non-critical progress heartbeat fails.
    }
  };

  const closePlayer = async () => {
    await sendProgress(false);
    setNowPlaying(null);
    setMessage("Progress saved. Returning to the catalogue.");
    await loadCatalog().catch(() => undefined);
  };

  const handleKeys = (event: KeyboardEvent<HTMLElement>) => {
    if ((event.key === "Escape" || event.key === "BrowserBack") && nowPlaying) {
      event.preventDefault();
      void closePlayer();
      return;
    }
    if (!event.key.startsWith("Arrow")) return;
    const current = document.activeElement as HTMLElement | null;
    if (!current?.matches("[data-tv-card]")) return;
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-tv-card]"));
    const currentRect = current.getBoundingClientRect();
    const horizontal = event.key === "ArrowLeft" || event.key === "ArrowRight";
    const direction = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
    const candidates = cards
      .filter((card) => card !== current)
      .map((card) => ({ card, rect: card.getBoundingClientRect() }))
      .filter(({ rect }) => {
        const delta = horizontal ? rect.left - currentRect.left : rect.top - currentRect.top;
        return Math.sign(delta) === direction;
      })
      .sort((a, b) => {
        const aPrimary = horizontal ? Math.abs(a.rect.left - currentRect.left) : Math.abs(a.rect.top - currentRect.top);
        const bPrimary = horizontal ? Math.abs(b.rect.left - currentRect.left) : Math.abs(b.rect.top - currentRect.top);
        const aSecondary = horizontal ? Math.abs(a.rect.top - currentRect.top) : Math.abs(a.rect.left - currentRect.left);
        const bSecondary = horizontal ? Math.abs(b.rect.top - currentRect.top) : Math.abs(b.rect.left - currentRect.left);
        return aPrimary * 10 + aSecondary - (bPrimary * 10 + bSecondary);
      });
    if (candidates[0]) {
      event.preventDefault();
      candidates[0].card.focus();
    }
  };

  return (
    <main className="tvShell" onKeyDownCapture={handleKeys}>
      <header className="tvHeader">
        <Link href="/" className="tvBrand" aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>TV</span>
        </Link>
        <div className="tvStatus" aria-live="polite"><i className={phase} />{message}</div>
        <span className="tvMode">PRIVATE DEVICE TEST</span>
      </header>

      {nowPlaying ? (
        <section className="tvPlayer">
          <button className="playerBack" onClick={() => void closePlayer()} autoFocus>← Back to browse</button>
          <video
            ref={videoRef}
            src={nowPlaying.session.manifestUrl}
            controls
            autoPlay
            playsInline
            onLoadedMetadata={(event) => {
              if (nowPlaying.item.resumePositionSeconds > 0) {
                event.currentTarget.currentTime = nowPlaying.item.resumePositionSeconds;
              }
            }}
            onTimeUpdate={() => void sendProgress(false)}
            onPause={() => void sendProgress(false)}
            onEnded={() => void sendProgress(true)}
          >
            {nowPlaying.session.captions.map((caption) => (
              <track
                key={caption.url}
                kind="captions"
                src={caption.url}
                srcLang={caption.language}
                label={caption.label}
                default
              />
            ))}
          </video>
          <div className="playerMeta">
            <span>{label(nowPlaying.item.classification)}</span>
            <h1>{nowPlaying.item.title}</h1>
            <p>{nowPlaying.item.disclosure}</p>
          </div>
        </section>
      ) : phase === "waiting" && activation ? (
        <section className="tvActivation">
          <div className="activationCopy">
            <p className="tvKicker">CONNECT THIS TELEVISION</p>
            <h1>Scan. Approve. Watch.</h1>
            <p>Use the camera on your phone, or open the private approval page and enter the code.</p>
            <a href={activation.verificationUriComplete} target="_blank" rel="noreferrer" className="tvAction">
              Open approval page
            </a>
            <small>The device credential stays in this television&apos;s memory and is never shown in the QR code.</small>
          </div>
          <div className="activationCode">
            <div className="qrFrame"><img src={activation.qrDataUrl} alt="QR code to approve this television" /></div>
            <span>{activation.verificationUri.replace(/^https?:\/\//, "")}</span>
            <strong>{activation.userCode}</strong>
            <p><i /> Waiting for approval</p>
          </div>
        </section>
      ) : phase === "ready" && catalog ? (
        <section className="tvBrowse">
          <div className="tvWelcome">
            <p className="tvKicker">TNGO OWNED PLAYBACK SPINE</p>
            <h1>Built for shooters.</h1>
            <p>One catalogue. One viewing history. Web, mobile and television clients sharing the same owned API.</p>
          </div>
          {catalog.rails.length ? catalog.rails.map((rail) => (
            <section className="tvRail" key={rail.id}>
              <div className="tvRailHead"><h2>{rail.title}</h2><span>{rail.items.length} title</span></div>
              <div className="tvCards">
                {rail.items.map((item) => (
                  <button data-tv-card type="button" className="tvCard" key={`${rail.id}-${item.id}`} onClick={() => void play(item)}>
                    <span className="cardArt"><img src="/tngo-logo.png" alt="" /><i>{label(item.classification)}</i></span>
                    <span className="cardBody">
                      <b>{item.title}</b>
                      <small>{item.channelName} · {duration(item.durationSeconds)}</small>
                      {item.resumePositionSeconds > 0 && !item.completed && (
                        <span className="progressBar"><i style={{ width: `${Math.min(100, item.resumePositionSeconds / Math.max(1, item.durationSeconds) * 100)}%` }} /></span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )) : (
            <div className="tvEmpty">
              <p className="tvKicker">CATALOGUE CONNECTED</p>
              <h2>No playable title yet.</h2>
              <p>Open TNGO Studio and install the owned playback test. It will be archived to R2 and appear here as a published title.</p>
              <Link className="tvAction" href="/studio">Open Studio</Link>
            </div>
          )}
        </section>
      ) : (
        <section className="tvLoading">
          <div className="loadingGlyph"><i /><i /><i /></div>
          <p className="tvKicker">TNGO TELEVISION</p>
          <h1>{phase === "expired" ? "Code expired." : phase === "error" ? "Connection stopped." : "Starting securely."}</h1>
          <p>{message}</p>
          {(phase === "expired" || phase === "error") && <button onClick={() => window.location.reload()}>Create a new code</button>}
        </section>
      )}
    </main>
  );
}
