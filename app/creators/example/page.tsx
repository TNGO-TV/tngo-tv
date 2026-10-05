import type { Metadata } from "next";
import "./creator-screen.css";

export const metadata: Metadata = { title: "Creator example | TNGO TV", alternates: { canonical: "/creators/example" } };

export default function CreatorExample() {
  return (
    <main className="creatorScreen">
      <p>CREATOR</p>
      <h1>Creator channel</h1>
      <span data-mark="tngo-badge">TNGO verified</span>
    </main>
  );
}
