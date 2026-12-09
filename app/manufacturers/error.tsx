"use client";
/* eslint-disable @next/next/no-html-link-for-pages -- Recovery uses full document navigation after a route failure. */
import "./brand-recovery.css";
import { useReloadOnceAfterError } from "../error-recovery";

export default function BrandPageError({ error }: { error?: Error }) {
  useReloadOnceAfterError(error);
  return (
    <main className="brandRecovery" aria-labelledby="brand-recovery-heading">
      <p className="brandRecoveryKicker">THE BRANDS CHANNEL</p>
      <h1 id="brand-recovery-heading">Brand page could not load.</h1>
      <p>Something interrupted this page. Try again, or explore another channel.</p>
      <div className="brandRecoveryActions">
        <button type="button" onClick={() => window.location.reload()}>
          Retry page
        </button>
        <a href="/brands">Browse brands</a>
        <a href="/watch">Return to Watch</a>
      </div>
    </main>
  );
}
