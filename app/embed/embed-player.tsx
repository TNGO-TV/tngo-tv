"use client";

import { HomeMediaPlayer } from "../home-media-player";
import { TngoAgeGate, useTngoAgeGate } from "../age-gate";
import type { ProductMoment } from "../../lib/domain/product-moment";
import "./embed.css";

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
  if (!source) return <p role="status">Playback is temporarily unavailable</p>;
  return (
    <main className="tngoEmbed">
      {accepted ? (
        <HomeMediaPlayer eyebrow={channel} title={title} source={source} hls moments={moments} />
      ) : (
        <TngoAgeGate accepted={accepted} onAccept={accept} />
      )}
    </main>
  );
}
