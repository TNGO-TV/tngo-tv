"use client";
import { useOpenJoin } from "../figma-layouts/visitor-navigation";
import { routeAccess } from "../../lib/domain/access";
import "./film-player.css";
import { ZinzanOverlay, type ZinzanExperience } from "./zinzan-overlay";
import { FilmViewer } from "./film-viewer";
import { TngoPlayer } from "../player/tngo-player";
import { useCallback, useMemo, type ReactNode } from "react";

/**
 * Watch and film pages play through TngoPlayer (Video.js v10 on Mux) in film mode. This wrapper
 * keeps the Watch-specific parts: signed-in watch time, the details block under the player and
 * Zin.Zan product pins. Free viewers press Play on films like members: those playback endpoints
 * apply the free rules and the player shows its join panel when a film is not free for them.
 * An endpoint that is for members only opens the membership prompt without a request.
 */
export type FilmPlayerProps = {
  title: string;
  endpoint?: string;
  poster?: string;
  priorityPoster?: boolean;
  captionsEndpoint?: string;
  /** Signed-in watch-time and resume endpoint. */
  progressEndpoint?: string;
  className?: string;
  /** Shown over the poster until playback starts (e.g. title block on Watch). */
  overlay?: ReactNode;
  /** Use only when this player is mounted by an explicit Play/tile gesture. */
  startOnMount?: boolean;
  details?: ReactNode;
  zinzan?: ZinzanExperience;
  panelNodes?: Record<string, string>;
  dotNodes?: string[][];
  onZinzanView?: (view: "dots" | "detail" | "added" | "cart-error") => void;
};

type WebkitVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => void };

/** Full screen for a page's own button: the player frame, or the video itself on iPhone. */
export function enterFilmFullscreen(element: Element | null, media: WebkitVideo | null) {
  const frame = element as WebkitElement | null;
  if (frame?.requestFullscreen)
    void frame.requestFullscreen().catch(() => media?.webkitEnterFullscreen?.());
  else if (frame?.webkitRequestFullscreen) frame.webkitRequestFullscreen();
  else media?.webkitEnterFullscreen?.();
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
  title,
  endpoint,
  poster,
  priorityPoster = false,
  captionsEndpoint,
  progressEndpoint,
  className,
  overlay,
  details,
  zinzan,
  onZinzanView,
  panelNodes,
  dotNodes,
  startOnMount = false,
}: FilmPlayerProps) {
  const openJoin = useOpenJoin();
  const membersOnly = Boolean(
    endpoint && routeAccess(new URL(endpoint, "https://tngo.tv").pathname) !== "visitor",
  );
  const interceptPlay = useCallback(() => {
    if (!openJoin || !membersOnly) return false;
    openJoin();
    return true;
  }, [openJoin, membersOnly]);
  const productPins = useCallback(
    (media: HTMLVideoElement) =>
      zinzan ? (
        <FilmProductPins
          media={media}
          panelNodes={panelNodes}
          dotNodes={dotNodes}
          onView={onZinzanView}
          experience={zinzan}
        />
      ) : null,
    [zinzan, panelNodes, dotNodes, onZinzanView],
  );
  return (
    <>
      <div className={`filmPlayer${className ? ` ${className}` : ""}`}>
        <TngoPlayer
          mode="film"
          title={title}
          endpoint={endpoint}
          poster={poster}
          priorityPoster={priorityPoster}
          captionsEndpoint={captionsEndpoint}
          heartbeatEndpoint={progressEndpoint}
          qualityMonitoring
          overlay={overlay}
          startOnMount={startOnMount}
          interceptPlay={interceptPlay}
          productPins={productPins}
          productPinsEnabled={Boolean(zinzan?.moments.length)}
        />
      </div>
      {details}
    </>
  );
}

/** Zin.Zan's overlay over the playing film; it reads the media element through a stable ref. */
function FilmProductPins({
  media,
  ...props
}: { media: HTMLVideoElement } & Omit<Parameters<typeof ZinzanOverlay>[0], "mediaRef">) {
  const mediaRef = useMemo(() => ({ current: media }), [media]);
  return <ZinzanOverlay {...props} mediaRef={mediaRef} />;
}
