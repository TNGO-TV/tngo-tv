import type { Metadata } from "next";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import "./academy-broadcast.css";

export const metadata: Metadata = { title: "Academy | TNGO TV", alternates: { canonical: "/academy" } };

export default function AcademyScreen() {
  return (
    <main className="tngoAcademyBroadcast">
      <nav className="tngoAcademyMove" aria-label="TNGO">
        <a href="/">Home</a>
        <a href="/brands/pof-usa">POF USA</a>
        <a href="/brands/hardy-rifles">Hardy Rifles</a>
        <a href="/brands/archon-firearms">Archon Firearms</a>
        <a href="/brands/grayboe-rifle-stocks">Grayboe Rifle Stocks</a>
        <a href="/creators/example">Creator</a>
      </nav>
      <section className="tngoAcademyFrame" aria-label="Academy">
        <p className="tngoAcademyIdent">TNGO ACADEMY</p>
        <h1>Academy</h1>
        <p className="tngoAcademyLine">A programme on this screen. The record stays in Odoo. One milestone opens when it is ready.</p>
        <div className="tngoAcademyLower">
          {plannedAcademyCourses.map((course) => <a key={course.slug} href={`/academy/upcoming/${course.slug}`}>{course.title}</a>)}
        </div>
      </section>
    </main>
  );
}
