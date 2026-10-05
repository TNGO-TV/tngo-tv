import type { Metadata } from "next";
import "./tv/channel-screen.css";

export const metadata: Metadata = { title: "TNGO TV", alternates: { canonical: "/" } };

export default function HomeScreen() {
  return (
    <main className="tngoNetwork">
      <nav className="tngoNetworkBar" aria-label="TNGO">
        <a href="/">TNGO</a>
        <a href="/brands/pof-usa">POF USA</a>
        <a href="/brands/hardy-rifles">Hardy Rifles</a>
        <a href="/brands/archon-firearms">Archon Firearms</a>
        <a href="/brands/grayboe-rifle-stocks">Grayboe Rifle Stocks</a>
        <a href="/academy">Academy</a>
        <a href="/creators/example">Creator</a>
      </nav>
      <section className="tngoNetworkFrame" aria-label="TNGO home">
        <header className="tngoNetworkId">
          <span className="tngoNetworkLogo" data-slot="logo_on_light">TNGO</span>
          <h1>Television</h1>
          <p>Open a channel or Academy.</p>
        </header>
      </section>
    </main>
  );
}
