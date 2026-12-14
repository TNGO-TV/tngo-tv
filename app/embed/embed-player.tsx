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
  client,
}: {
  title: string;
  channel: string;
  source?: string;
  moments: Promise<ProductMoment[]>;
  client?: { name?: string; logo?: string };
}) {
  const { accepted, accept } = useTngoAgeGate();
  const productPins = useCallback(
    (media: HTMLVideoElement) => <EmbedProductPins media={media} moments={moments} />,
    [moments],
  );
  if (!source) return <p role="status">Playback is temporarily unavailable</p>;
  return (
    <main className="tngoEmbed" data-skin="zinzan">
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
          <EmbedSkin channel={channel} client={client} />
        </>
      ) : (
        <TngoAgeGate accepted={accepted} onAccept={accept} />
      )}
    </main>
  );
}

/**
 * The Zin.Zan skin of TNGO's player, in the frame below the picture (never over the video):
 * the TNGO icon, "powered by" the full Zin.Zan logo, and the client's logo on the right.
 * TNGO is the player on every site that embeds it; Zin.Zan is the shopping software inside it.
 */
function EmbedSkin({
  channel,
  client,
}: {
  channel: string;
  client?: { name?: string; logo?: string };
}) {
  return (
    <footer className="embedSkin">
      <a className="embedSkinTngo" href="/" target="_blank" rel="noopener">
        <img src="/branding/tngo-icon-96.webp" alt="TNGO TV" width={51} height={96} />
      </a>
      <span className="embedSkinPowered">
        <small>powered by</small>
        <img src="/branding/zinzan-logo.webp" alt="Zin.Zan" width={463} height={96} />
      </span>
      {client?.logo ? (
        <img
          className="embedSkinClient"
          src={client.logo}
          alt={client.name ?? channel}
          width={200}
          height={96}
        />
      ) : null}
    </footer>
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
