import { WatchShell } from "../watch-shell";
import "../watch.css";
import { FilmPlayerSpinner } from "../film-player-spinner";
export default function Loading() {
  return (
    <WatchShell>
      <main className="wxMain" aria-busy="true">
        <FilmPlayerSpinner label="Loading" />
      </main>
    </WatchShell>
  );
}
