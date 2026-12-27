"use client";
import { useSyncExternalStore } from "react";
import { tngoPlayerSource } from "../../lib/domain/tngo-player";
import { TngoPlayer } from "../player/tngo-player";
import type { createBroadcastRoom, Picture } from "./broadcast";

export function Broadcast({ room }: { room: ReturnType<typeof createBroadcastRoom> }) {
  const live = useSyncExternalStore(room.subscribe, room.getSnapshot, () => null);
  return <PicturePlayer live={live} />;
}
export function PicturePlayer({ live }: { live: Picture | null }) {
  // The site player and CSP currently allow only signed Mux playback.
  if (!live || !tngoPlayerSource(live.stream_hls)) return null;
  return (
    <>
      <TngoPlayer
        key={live.stream_hls}
        mode="live"
        title={live.title}
        manifestUrl={live.stream_hls}
      />
      <div role="status">
        {live.presenter && <p>{live.presenter}</p>}
        {live.cue && <p>{live.cue}</p>}
      </div>
    </>
  );
}
