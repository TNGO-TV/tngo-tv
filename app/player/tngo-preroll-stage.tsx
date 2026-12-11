"use client";
/**
 * The one pre-roll a free viewer sees before a full film. Loaded only when a spot is served. It
 * shows the disclosure ("Sponsored" or "From TNGO") for the whole spot, offers Skip after the
 * configured seconds and reports each event once against the server's ticket.
 */
import { OutboundLink } from "../outbound-link";
import { MuxVideo } from "@videojs/react/media/mux-video/hls-js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { TngoPreroll } from "./tngo-player";

function report(ticket: string, event: "impression" | "complete" | "skip" | "click") {
  void fetch("/api/v1/prerolls/events", {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ticket, event }),
  }).catch(() => undefined);
}

export default function TngoPrerollStage({
  preroll,
  onDone,
}: {
  preroll: TngoPreroll;
  onDone: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(false);
  const done = useRef(false);
  const finish = useCallback(
    (event?: "complete" | "skip") => {
      if (done.current) return;
      done.current = true;
      if (event) report(preroll.ticket, event);
      onDone();
    },
    [onDone, preroll.ticket],
  );
  // A spot that never starts must not hold the film back.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!started.current) finish();
    }, 8000);
    return () => clearTimeout(timer);
  }, [finish]);
  const remaining = Math.max(0, Math.ceil(preroll.skipAfterSeconds - elapsed));
  const source = preroll.source.kind === "mux" ? preroll.source : null;
  if (!source) return null;
  return (
    <div
      className="tngoPreroll"
      role="region"
      aria-label={`${preroll.label}: ${preroll.advertiserName}`}
    >
      <MuxVideo
        source={{ playbackId: source.playbackId, playback: { token: source.token } }}
        autoPlay
        playsInline
        onPlaying={() => {
          if (started.current) return;
          started.current = true;
          report(preroll.ticket, "impression");
        }}
        onTimeUpdate={(event) => setElapsed((event.currentTarget as HTMLVideoElement).currentTime)}
        onEnded={() => finish("complete")}
        onError={() => finish()}
      />
      <p className="tngoPrerollLabel">
        <strong>{preroll.label}</strong> · {preroll.advertiserName}
      </p>
      {preroll.ctaLabel && preroll.destinationUrl ? (
        <OutboundLink
          section="video_showcase"
          entityName={preroll.advertiserName}
          className="tngoPrerollCta"
          href={preroll.destinationUrl}
          paidPlacement={preroll.kind === "sponsor"}
          onClick={() => report(preroll.ticket, "click")}
        >
          {preroll.ctaLabel}
        </OutboundLink>
      ) : null}
      <button
        type="button"
        className="tngoPrerollSkip"
        disabled={remaining > 0}
        onClick={() => finish("skip")}
      >
        {remaining > 0 ? `Skip in ${remaining}` : "Skip"}
      </button>
    </div>
  );
}
