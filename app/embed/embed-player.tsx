"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { TngoPlayer } from "../player/tngo-player";
import { TngoAgeGate, useTngoAgeGate } from "../age-gate";
import { ProductMoments } from "./product-moments";
import type { ProductMoment } from "../../lib/domain/product-moment";
import "./embed.css";

/** The embed route plays through TngoPlayer in embed mode: no TNGO session, no watch time. */
export function EmbedPlayer({
  title,
  channel,
  source,
  moments,
}: {
  title: string;
  channel: string;
  source?: string;
  moments: Promise<ProductMoment[]>;
}) {
  const { accepted, accept } = useTngoAgeGate();
  const productPins = useCallback(
    (media: HTMLVideoElement) => <EmbedProductPins media={media} moments={moments} />,
    [moments],
  );
  if (!source) return <p role="status">Playback is temporarily unavailable</p>;
  return (
    <main className="tngoEmbed">
      {accepted ? (
        <>
          <TngoPlayer
            mode="embed"
            title={title}
            manifestUrl={source}
            qualityMonitoring
            productPins={productPins}
            productPinsEnabled
          />
          <div className="embedMeta">
            <small>{channel}</small>
            <strong>{title}</strong>
          </div>
        </>
      ) : (
        <TngoAgeGate accepted={accepted} onAccept={accept} />
      )}
    </main>
  );
}

/** Product moments for the embed's confirmed Zin.Zan timeline, following the playing media. */
function EmbedProductPins({
  media,
  moments,
}: {
  media: HTMLVideoElement;
  moments: Promise<ProductMoment[]>;
}) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const sync = () => setSeconds(media.currentTime);
    media.addEventListener("timeupdate", sync);
    return () => media.removeEventListener("timeupdate", sync);
  }, [media]);
  return (
    <Suspense fallback={null}>
      <ProductMoments timeline={moments} seconds={seconds} pause={() => media.pause()} />
    </Suspense>
  );
}
