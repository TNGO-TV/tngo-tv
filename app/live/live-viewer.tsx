"use client";
import { useEffect, useState } from "react";
import { broadcastHls, type Picture } from "./broadcast";
import { PicturePlayer } from "./viewer";
import { tngoPlayerSource } from "../../lib/domain/tngo-player";

export function LiveViewer({ showId }: { showId: string }) {
  const [joining, setJoining] = useState(false);
  const [live, setLive] = useState<Picture | null>(null);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (!joining) return;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 12000);
    let disposed = false;
    async function read() {
      const response = await fetch("/live/room?show_id=" + encodeURIComponent(showId), {
        cache: "no-store",
        signal: abort.signal,
      });
      if (response.status !== 200 || !response.body) return;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      while (!disposed) {
        const { value, done } = await reader.read();
        if (done) return;
        pending += value;
        const lines = pending.split("\n");
        pending = lines.pop() ?? "";
        if (pending.length > 8192) return;
        for (const line of lines) {
          const picture: Picture = JSON.parse(line);
          if (!broadcastHls(picture.stream_hls) || !tngoPlayerSource(picture.stream_hls)) return;
          clearTimeout(timeout);
          if (!disposed) setLive(picture);
        }
      }
    }
    void read()
      .catch(() => {})
      .finally(() => {
        clearTimeout(timeout);
        abort.abort();
        if (!disposed) {
          setLive(null);
          setJoining(false);
          setEnded(true);
        }
      });
    return () => {
      disposed = true;
      clearTimeout(timeout);
      abort.abort();
    };
  }, [joining, showId]);
  if (live) return <PicturePlayer live={live} />;
  return (
    <div>
      <p role="status">
        {joining ? "Connecting to the broadcast…" : ended ? "The broadcast is unavailable." : ""}
      </p>
      <button className="tv-btn-lime" disabled={joining} onClick={() => setJoining(true)}>
        {ended ? "Reconnect" : "Join broadcast"}
      </button>
    </div>
  );
}
