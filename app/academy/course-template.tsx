import Link from "next/link";
import {
  academyCourseLayout,
  type AcademyLayoutInput,
} from "../../lib/domain/academy-course-layout";
import "./academy-course-screen.css";

export function AcademyCourseTemplate({ course }: { course: AcademyLayoutInput }) {
  const layout = academyCourseLayout(course);
  const rows: (typeof layout.units)[] = [];
  for (let index = 0; index < layout.units.length; index += layout.rowSize)
    rows.push(layout.units.slice(index, index + layout.rowSize));
  return (
    <article className="academyCourseScreen">
      <nav className="academyCourseMove" aria-label="TNGO">
        <Link prefetch={false} href="/academy">
          Academy
        </Link>
        <Link prefetch={false} href="/">
          Home
        </Link>
      </nav>
      <section className="academyCourseFrame">
        <p>TNGO ACADEMY</p>
        <h1>{layout.title}</h1>
        <p>
          {layout.access === "free"
            ? "Free"
            : layout.access === "free-until"
              ? `Free through episode ${layout.freeUntil}`
              : "Paywalled"}
        </p>
        <p>{layout.milestone}</p>
        {rows.length === 0 ? (
          <p>No units recorded for this milestone.</p>
        ) : (
          rows.map((row, index) => (
            <ol className="academyCourseRow" key={index}>
              {row.map((unit) => (
                <li key={unit.position}>
                  <span>{unit.kind === "quiz" ? "Quiz" : "Lesson"}</span>
                  <strong>{unit.title}</strong>
                </li>
              ))}
            </ol>
          ))
        )}
        {layout.laterMilestones > 0 ? <p>Later milestones stay closed.</p> : null}
      </section>
    </article>
  );
}
