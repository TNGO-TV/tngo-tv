/* eslint-disable @next/next/no-html-link-for-pages -- Recovery uses full document navigation after an unavailable route. */
import "./brand-recovery.css";

export default function BrandPageNotFound() {
  return (
    <main className="brandRecovery" aria-labelledby="brand-recovery-heading">
      <p className="brandRecoveryKicker">THE BRANDS CHANNEL</p>
      <h1 id="brand-recovery-heading">Channel not found.</h1>
      <p>This channel is unavailable. Browse the published brand channels or return to Watch.</p>
      <div className="brandRecoveryActions">
        <a href="/manufacturers">Browse brands</a>
        <a href="/watch">Return to Watch</a>
      </div>
    </main>
  );
}
