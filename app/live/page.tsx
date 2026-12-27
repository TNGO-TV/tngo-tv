import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";
import { scheduledBroadcast } from "./selection";
import { LiveViewer } from "./live-viewer";
import "../ui/photo-page.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Live | TNGO TV", alternates: { canonical: "/live" } };

export default async function LivePage() {
  const show = await scheduledBroadcast();
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <AgeGateBoundary />
      <div className="photoSection tv-container">
        <h1>{show?.title ?? "Live broadcasts"}</h1>
        {show ? (
          <LiveViewer key={show.id} showId={show.id} />
        ) : (
          <p>No broadcast is on air right now.</p>
        )}
        <Link href="/watch" prefetch={false} className="tv-btn-ghost">
          Browse films
        </Link>
      </div>
    </main>
  );
}
