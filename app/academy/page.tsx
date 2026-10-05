import type { Metadata } from "next";
import { plannedAcademyCourses } from "../../lib/domain/academy-planned";
import "./academy-broadcast.css";

export const metadata: Metadata = { title: "Academy | TNGO TV", alternates: { canonical: "/academy" } };

export default function AcademyLanding() {
  return (
    <main className="academyBroadcast">
      <div className="academyBroadcastFrame">
        <p>TNGO ACADEMY</p>
        <h1>Know more. Be ready.</h1>
        <p>Practical programmes for ownership, the range, and the home. Records stay in Odoo.</p>
      </div>
      <section>
        <h2>Courses in preparation</h2>
        <ul>
          {plannedAcademyCourses.map((course) => (
            <li key={course.slug}><a href={`/academy/upcoming/${course.slug}`}>{course.title}</a></li>
          ))}
        </ul>
      </section>
    </main>
  );
}
