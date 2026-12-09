"use client";

import QRCode from "qrcode";
import { KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import { TngoPlayer } from "../player/tngo-player";
import { PageHead } from "../ui/page-head";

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
/** A signed Mux HLS manifest for one episode. */
type PlaybackSession = { manifestUrl: string; protocol: "hls"; expiresAt: string };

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
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        reject(new DOMException("Activation cancelled", "AbortError"));
      },
      { once: true },
    );
  });
}

/** Focusable controls (film tiles and Connect television) for remote arrow keys. */
const CARD = ".tvCard";

function duration(value: number) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export default function TelevisionPage() {
  const tokenRef = useRef("");
  const startedRef = useRef(false);
  const lastProgressRef = useRef(0);
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const [phase, setPhase] = useState<"starting" | "waiting" | "ready" | "error" | "expired">(
    "starting",
  );
  const [activation, setActivation] = useState<Activation | null>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [nowPlaying, setNowPlaying] = useState<{
    item: CatalogItem;
    session: PlaybackSession;
  } | null>(null);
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
      document.querySelector<HTMLElement>(CARD)?.focus();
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
          deviceName: "TNGO television",
          deviceTokenHash: await sha256(bearer),
        }),
        signal: controller.signal,
      });
      const payload = (await response.json()) as Omit<Activation, "qrDataUrl"> & {
        message?: string;
      };
      if (!response.ok)
        throw new Error(payload.message ?? "Television activation could not start.");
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
        if (!pollResponse.ok)
          throw new Error(poll.message ?? "Television approval could not be checked.");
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
    const video = mediaRef.current;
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
          durationSeconds: Number.isFinite(video.duration)
            ? video.duration
            : nowPlaying.item.durationSeconds,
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

  // The player's media element resumes where the viewer stopped and reports progress.
  const sendProgressRef = useRef(sendProgress);
  useEffect(() => {
    sendProgressRef.current = sendProgress;
  });
  const resumeAt = nowPlaying?.item.resumePositionSeconds ?? 0;
  const detachMedia = useRef<() => void>(() => {});
  const onMedia = useCallback(
    (media: HTMLVideoElement | null) => {
      detachMedia.current();
      detachMedia.current = () => {};
      mediaRef.current = media;
      if (!media) return;
      const resume = () => {
        if (resumeAt > 0) media.currentTime = resumeAt;
      };
      const progress = () => void sendProgressRef.current(false);
      const ended = () => void sendProgressRef.current(true);
      if (media.readyState >= HTMLMediaElement.HAVE_METADATA) resume();
      else media.addEventListener("loadedmetadata", resume, { once: true });
      media.addEventListener("timeupdate", progress);
      media.addEventListener("pause", progress);
      media.addEventListener("ended", ended);
      detachMedia.current = () => {
        media.removeEventListener("loadedmetadata", resume);
        media.removeEventListener("timeupdate", progress);
        media.removeEventListener("pause", progress);
        media.removeEventListener("ended", ended);
      };
    },
    [resumeAt],
  );

  const handleKeys = (event: KeyboardEvent<HTMLElement>) => {
    if ((event.key === "Escape" || event.key === "BrowserBack") && nowPlaying) {
      event.preventDefault();
      void closePlayer();
      return;
    }
    if (!event.key.startsWith("Arrow")) return;
    const current = document.activeElement as HTMLElement | null;
    if (!current?.matches(CARD)) return;
    const cards = Array.from(document.querySelectorAll<HTMLElement>(CARD));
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
        const aPrimary = horizontal
          ? Math.abs(a.rect.left - currentRect.left)
          : Math.abs(a.rect.top - currentRect.top);
        const bPrimary = horizontal
          ? Math.abs(b.rect.left - currentRect.left)
          : Math.abs(b.rect.top - currentRect.top);
        const aSecondary = horizontal
          ? Math.abs(a.rect.top - currentRect.top)
          : Math.abs(a.rect.left - currentRect.left);
        const bSecondary = horizontal
          ? Math.abs(b.rect.top - currentRect.top)
          : Math.abs(b.rect.left - currentRect.left);
        return aPrimary * 10 + aSecondary - (bPrimary * 10 + bSecondary);
      });
    if (candidates[0]) {
      event.preventDefault();
      candidates[0].card.focus();
    }
  };

  const rails = catalog?.rails.filter((rail) => rail.items.length) ?? [];
  const connect =
    phase === "waiting" && activation ? (
      <a className="tv-btn-lime tvCard" href={activation.verificationUriComplete}>
        Connect television
      </a>
    ) : phase === "expired" || phase === "error" ? (
      <button type="button" className="tv-btn-lime tvCard" onClick={() => window.location.reload()}>
        Create a new code
      </button>
    ) : phase === "ready" ? null : (
      <button type="button" className="tv-btn-lime" disabled>
        Connect television
      </button>
    );

  return (
    <main id="main-content" className="tv-surface" onKeyDownCapture={handleKeys}>
      <PageHead
        eyebrow="TNGO TV"
        title="Scan. Approve. Watch."
        lede="Scan the code with your phone, approve this television, then choose a film."
      />
      <section className="tv-section">
        <div className="tv-container grid gap-6">
          {phase !== "ready" && (
            <section className="tv-panel" aria-labelledby="tv-connect">
              <h2 id="tv-connect" className="mb-4 text-xl font-bold">
                Connect your television
              </h2>
              <div className="tvPairing">
                {phase === "waiting" && activation ? (
                  <>
                    <img
                      src={activation.qrDataUrl}
                      srcSet={`${activation.qrDataUrl} 2x`}
                      alt="QR code to approve this television"
                      width={180}
                      height={180}
                    />
                    <p>
                      <strong className="tv-mono">{activation.userCode}</strong> ·{" "}
                      {activation.verificationUri.replace(/^https?:\/\//, "")}
                    </p>
                  </>
                ) : null}
              </div>
              {connect && <div className="tv-actions mt-4">{connect}</div>}
            </section>
          )}
          <p className="tv-status" role="status" aria-live="polite">
            {message}
          </p>
          {nowPlaying && (
            <section className="tv-panel" aria-labelledby="tv-playing">
              <h2 id="tv-playing" className="mb-4 text-xl font-bold">
                Now playing
              </h2>
              <div className="tvStage">
                <TngoPlayer
                  key={nowPlaying.session.manifestUrl}
                  mode="film"
                  title={nowPlaying.item.title}
                  manifestUrl={nowPlaying.session.manifestUrl}
                  startOnMount
                  onMedia={onMedia}
                />
                <button
                  type="button"
                  className="tv-btn-ghost tvBack"
                  onClick={() => void closePlayer()}
                  autoFocus
                >
                  Back to films
                </button>
              </div>
            </section>
          )}
          {phase !== "ready" ? (
            <p className="tv-empty">Films appear once this television is approved.</p>
          ) : rails.length === 0 ? (
            <p className="tv-empty">No films are available yet.</p>
          ) : (
            rails.map((rail) => (
              <section key={rail.id} aria-labelledby={`tv-rail-${rail.id}`}>
                <h2 id={`tv-rail-${rail.id}`} className="mb-4 text-xl font-bold">
                  {rail.title}
                </h2>
                <ul className="tvFilms">
                  {rail.items.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="tvCard tvFilm"
                        aria-label={`Play ${item.title}`}
                        onClick={() => void play(item)}
                      >
                        <span className="tvFilmTitle">{item.title}</span>
                        <span className="tv-mono tvFilmMeta">
                          {item.channelName} · {duration(item.durationSeconds)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </section>
    </main>
  );
}
