import type { Metadata } from "next";
import "./academy-screen.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description: "Academy on the TNGO screen. Programme records stay in Odoo.",
  alternates: { canonical: "/academy" },
};

export default function AcademyScreen() {
  return (
    <main className="academyBroadcast">
      <section className="academyFrame" aria-label="Academy">
        <p className="academyIdent">TNGO TELEVISION</p>
        <h1>Academy</h1>
        <p className="academyLower">On this screen when a programme is ready. The record stays in Odoo.</p>
      </section>
    </main>
  );
}
