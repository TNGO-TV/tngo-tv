import type { Metadata } from "next";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import "./academy-broadcast.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  description: "TNGO Academy on the programme screen. Records stay in Odoo.",
  alternates: { canonical: "/academy" },
};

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
        <h1>On the programme screen.</h1>
        <p className="tngoAcademyLine">One milestone opens when the Odoo record is ready. This is not a course shop.</p>
        <div className="tngoAcademyLower">
          {plannedAcademyCourses.map((course) => <a key={course.slug} href={`/academy/upcoming/${course.slug}`}>{course.title}</a>)}
        </div>
      </section>
    </main>
  );
}
