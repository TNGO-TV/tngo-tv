import type { Metadata } from "next";
import "./creator-screen.css";

export const metadata: Metadata = { title: "Creator example | TNGO TV", alternates: { canonical: "/creators/example" } };

export default function CreatorExample() {
  return (
    <main className="creatorScreen">
      <p>CREATOR</p>
      <h1>Creator example</h1>
      <span data-slot="logo_on_light" aria-label="Logo slot. The badge is not part of the logo." />
      <span data-mark="tngo-badge">TNGO verified</span>
      <p className="creatorLine">One example. Nothing listed yet.</p>
    </main>
  );
}
