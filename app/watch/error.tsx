"use client";
import { WatchShell } from "./watch-shell";
import { useReloadOnceAfterError } from "../error-recovery";
export default function Error({ error, reset }: { error?: Error; reset: () => void }) {
  useReloadOnceAfterError(error);
  return (
    <WatchShell>
      <main className="wxMain">
        <button className="wxRetry tv-btn-lime" type="button" onClick={reset} data-tv-focus="">
          Retry
        </button>
      </main>
    </WatchShell>
  );
}
