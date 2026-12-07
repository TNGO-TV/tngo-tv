"use client";

import { createPortal } from "react-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import { TngoPlayer } from "../player/tngo-player";
import "./content-tools.css";

type Props = {
  channelSlug: string;
  mediaId: string;
  title: string;
  artwork: string | null;
  disclosure: string;
};

/**
 * Private review of an unpublished channel film. It plays in TngoPlayer's private_preview mode:
 * the signed playback is issued by a same-origin POST and nothing is reported about the viewer.
 */
export default function BrandMediaPrivatePreview({
  channelSlug,
  mediaId,
  title,
  artwork,
  disclosure,
}: Props) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [close, open]);

  const modal =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className="bsPreviewScrim"
            onMouseDown={(event) => event.target === event.currentTarget && close()}
          >
            <section
              className="bsPreview"
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${mediaId}-preview-title`}
            >
              <header>
                <div>
                  <b>PRIVATE TNGO PLAYER</b>
                  <span>Channel review · not published</span>
                </div>
                <button type="button" onClick={close} aria-label="Close private player" autoFocus>
                  Close <i>×</i>
                </button>
              </header>
              <div className="bsPreviewStage">
                <TngoPlayer
                  mode="private_preview"
                  title={title}
                  endpoint={`/api/brand-studio/channels/${encodeURIComponent(channelSlug)}/official-media/${encodeURIComponent(mediaId)}/playback`}
                  endpointMethod="POST"
                  poster={artwork ?? undefined}
                  startOnMount
                />
              </div>
              <footer>
                <div>
                  <span>Private official-channel film</span>
                  <h2 id={`${mediaId}-preview-title`}>{title}</h2>
                </div>
                <p>{disclosure}</p>
              </footer>
            </section>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        className="bsPrivatePlay"
        type="button"
        onClick={(event) => {
          triggerRef.current = event.currentTarget;
          setOpen(true);
        }}
        aria-label={`Play ${title} privately in TNGO`}
      >
        <i aria-hidden="true">▶</i>
      </button>
      {modal}
    </>
  );
}
