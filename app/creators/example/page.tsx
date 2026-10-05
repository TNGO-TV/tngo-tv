import type { Metadata } from "next";
import "./creator-screen.css";

export const metadata: Metadata = { title: "Creator example | TNGO TV", alternates: { canonical: "/creators/example" } };

export default function CreatorExample() {
  return (
    <main className="creatorScreen">
      <section aria-label="Creator channel">
        <p>CREATOR</p>
        <h1>Creator channel</h1>
        <p className="creatorLine">One example. Nothing listed yet.</p>
        <span data-slot="logo_on_light" />
        <span data-mark="tngo-badge">TNGO verified</span>
      </section>
    </main>
  );
}
