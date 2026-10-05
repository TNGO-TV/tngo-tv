import type { Metadata } from "next";
import "./academy-screen.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description: "TNGO Academy on the screen.",
  alternates: { canonical: "/academy" },
};

export default function AcademyScreen() {
  return (
    <main className="tngoScreen">
      <p className="tngoScreenIdent">TNGO</p>
      <h1>Academy</h1>
      <p>On this screen when a programme is ready.</p>
    </main>
  );
}
