import type { Metadata } from "next";
import "./creator-screen.css";

export const metadata: Metadata = { title: "Creator example | TNGO TV", alternates: { canonical: "/creators/example" } };

export default function CreatorExample() {
  return (
    <main className="creatorScreen">
      <p>CREATOR</p>
      <h1>Creator channel</h1>
      <span data-slot="logo_on_light" aria-label="Logo slot. The badge is not part of the logo." />
      <span data-mark="tngo-badge">TNGO verified</span>
      <p style={{ letterSpacing: 0, color: "#f4f1ea", marginTop: 16 }}>Creator example.</p>
    </main>
  );
}
