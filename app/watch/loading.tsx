import { WatchShell } from "./watch-shell";
import "./watch.css";
export default function Loading() {
  return (
    <WatchShell>
      <main className="wxMain" aria-busy="true">
        <span className="filmPlayerSpinner" role="status" aria-label="Loading" />
      </main>
    </WatchShell>
  );
}
