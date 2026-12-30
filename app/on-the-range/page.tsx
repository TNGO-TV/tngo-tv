import type { Metadata } from "next";
import Link from "next/link";
import { AgeGateBoundary } from "../age-gate";
import catalog from "../../public/range-pack/v1/library.json";
export const metadata: Metadata = {
  title: "On The Range | TNGO TV",
  description: "TNGO range-day practice companion and printable resources.",
};
export default function OnTheRangePage() {
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <AgeGateBoundary />
      <section className="photoSection">
        <div className="tv-container">
          <div className="photoSectionHead">
            <h1>On The Range</h1>
          </div>
          <p>
            Browse the range-day pack. Open the installed TNGO app to download resources for offline
            use and keep your private session journal.
          </p>
          <div>
            <Link className="tv-btn-lime" href="/install">
              Get the app
            </Link>
          </div>
          <h2>Practice library</h2>
          <ul className="photoCards" data-columns="3">
            {catalog.drills.map((d) => (
              <li key={d.id}>
                <Link className="photoCard" href={`/r/${d.id}`}>
                  <span className="photoCardMeta">
                    {d.id} · {d.platform.replace(/_/g, " ")}
                  </span>
                  <h3>{d.name}</h3>
                  <p>{d.round_count} rounds</p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </main>
  );
}
