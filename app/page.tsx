import type { Metadata } from "next";
import "./home-screen.css";

export const metadata: Metadata = { title: "TNGO TV", alternates: { canonical: "/" } };

export default function HomeScreen() {
  return (
    <main className="homeScreen">
      <section aria-label="TNGO">
        <p>TNGO</p>
        <h1>TNGO</h1>
        <p className="homeLine">Television.</p>
      </section>
    </main>
  );
}
