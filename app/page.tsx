import type { Metadata } from "next";
import "./home-broadcast.css";
import "./tv/channel-screen.css";

export const metadata: Metadata = {
  title: "TNGO TV",
  description: "TNGO television.",
  alternates: { canonical: "/" },
};

export default function HomeBroadcast() {
  return (
    <main className="homeBroadcast">
      <nav className="tngoNetworkBar" aria-label="TNGO">
        <a href="/">TNGO</a>
        <a href="/brands/hardy-rifles">Hardy Rifles</a>
        <a href="/brands/pof-usa">POF USA</a>
        <a href="/brands/archon-firearms">Archon Firearms</a>
        <a href="/brands/grayboe-rifle-stocks">Grayboe Rifle Stocks</a>
        <a href="/academy">Academy</a>
        <a href="/creators/example">Creator</a>
      </nav>
      <p className="tngoNetworkBar">TNGO</p>
      <h1>Television</h1>
      <p className="tngoNetworkRail">The home screen. Nothing listed until it is ready.</p>
    </main>
  );
}
