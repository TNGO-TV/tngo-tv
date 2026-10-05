import type { Metadata } from "next";
import "./home-broadcast.css";

export const metadata: Metadata = {
  title: "TNGO TV",
  description: "TNGO television.",
  alternates: { canonical: "/" },
};

export default function HomeBroadcast() {
  return (
    <main className="homeBroadcast">
      <p>TNGO</p>
      <h1>Television</h1>
      <p>The home screen. Nothing listed until it is ready.</p>
    </main>
  );
}
