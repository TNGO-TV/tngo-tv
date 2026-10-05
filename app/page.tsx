import type { Metadata } from "next";
import "./home-screen.css";

export const metadata: Metadata = {
  title: "TNGO TV",
  description: "TNGO television.",
  alternates: { canonical: "/" },
};

export default function HomeScreen() {
  return (
    <main className="tngoScreen">
      <p className="tngoScreenIdent">TNGO</p>
      <h1>Television</h1>
      <p>The screen. Nothing listed until it is ready.</p>
    </main>
  );
}
