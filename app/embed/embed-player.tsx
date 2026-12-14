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
          <EmbedSkin channel={channel} title={title} client={client} />
        </>
      ) : (
        <TngoAgeGate accepted={accepted} onAccept={accept} />
      )}
    </main>
  );
}

/**
 * The Zin.Zan skin of TNGO's player: TNGO TV, powered by Zin.Zan, then the client's logo.
 * TNGO is the player on every site that embeds it; Zin.Zan is the shopping software inside it.
 */
function EmbedSkin({
  channel,
  title,
  client,
}: {
  channel: string;
  title: string;
  client?: { name?: string; logo?: string };
}) {
  return (
    <footer className="embedSkin">
      <a className="embedSkinTngo" href="https://tngo.tv" target="_blank" rel="noopener">
        <img src="/branding/tngo-white-160.webp" alt="TNGO TV" width={160} height={63} />
      </a>
      <span className="embedSkinPowered">
        <small>powered by</small>
        <img src="/branding/zinzan-logo.webp" alt="Zin.Zan" width={463} height={96} />
      </span>
      <span className="embedMeta">
        <small>{channel}</small>
        <strong>{title}</strong>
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
