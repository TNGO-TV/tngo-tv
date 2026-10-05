import type { Metadata } from "next";
import "./academy-broadcast.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description: "TNGO Academy on the programme screen. Records stay in Odoo.",
  alternates: { canonical: "/academy" },
};

export default function AcademyBroadcast() {
  return (
    <main className="academyBroadcast">
      <div className="academyBroadcastFrame" aria-label="Academy programme screen">
        <p>TNGO ACADEMY</p>
        <h1>Programme screen</h1>
        <p>Records stay in Odoo. Nothing is listed until a programme is published.</p>
      </div>
    </main>
  );
}
