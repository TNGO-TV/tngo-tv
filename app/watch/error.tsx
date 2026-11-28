"use client";
import { WatchShell } from "./watch-shell";
export default function Error({ reset }: { reset: () => void }) {
  return (
    <WatchShell>
      <main className="wxMain">
        <button className="wxRetry" onClick={reset} data-tv-focus="">
          Retry
        </button>
      </main>
    </WatchShell>
  );
}
