import type { Metadata } from "next";
import "./home-screen.css";

export const metadata: Metadata = { title: "TNGO TV", description: "TNGO television.", alternates: { canonical: "/" } };

export default function HomeScreen() {
  return (
    <main className="homeScreen">
      <section aria-label="TNGO">
        <p>TNGO</p>
        <h1>Television</h1>
        <p className="homeLine">Open a channel or Academy.</p>
        <nav aria-label="Products">
          <a href="/brands/pof-usa">Brands</a>
          <a href="/academy">Academy</a>
          <a href="/creators/example">Creator</a>
        </nav>
      </section>
    </main>
  );
}
