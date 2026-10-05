import type { Metadata } from "next";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import "./academy-screen.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description: "TNGO Academy on the programme screen. Records stay in Odoo.",
  alternates: { canonical: "/academy" },
};

export default function AcademyScreen() {
  return (
    <main className="academyScreen">
      <nav className="academyMove" aria-label="TNGO">
        <a href="/">Home</a>
        <a href="/brands/pof-usa">POF USA</a>
        <a href="/brands/hardy-rifles">Hardy Rifles</a>
        <a href="/brands/archon-firearms">Archon Firearms</a>
        <a href="/brands/grayboe-rifle-stocks">Grayboe Rifle Stocks</a>
        <a href="/creators/example">Creator</a>
      </nav>
      <section className="academyFrame" aria-label="Academy">
        <p className="academyIdent">TNGO ACADEMY</p>
        <h1>Know more. Be ready.</h1>
        <p className="academyLine">Knowledge on the same screen as the films. A programme opens one milestone at a time. The record stays in Odoo.</p>
        <div className="academyLower">
          {plannedAcademyCourses.map((course) => (
            <a key={course.slug} href={`/academy/upcoming/${course.slug}`}>{course.title}</a>
          ))}
        </div>
      </section>
    </main>
  );
}
