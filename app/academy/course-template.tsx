import { academyCourseLayout, type AcademyLayoutInput } from "../../lib/domain/academy-course-layout";
import "./academy-layout.css";

export function AcademyCourseTemplate({ course }: { course: AcademyLayoutInput }) {
  const layout = academyCourseLayout(course);
  const rows: typeof layout.units[] = [];
  for (let index = 0; index < layout.units.length; index += layout.rowSize) rows.push(layout.units.slice(index, index + layout.rowSize));
  return (
    <article className="academyCourse">
      <p>TNGO ACADEMY</p>
      <h1>{layout.title}</h1>
      <p>{layout.access === "free" ? "Free" : layout.access === "free-until" ? `Free through episode ${layout.freeUntil}` : "Paywalled"}</p>
      <p>{layout.milestone}</p>
      {rows.map((row, index) => (
        <ul className="academyRow" key={index}>
          {row.map((unit) => <li key={unit.position}><span>{unit.kind === "quiz" ? "Quiz" : "Lesson"}</span><strong>{unit.title}</strong></li>)}
        </ul>
      ))}
      {layout.laterMilestones > 0 ? <p>Later milestones stay closed.</p> : null}
    </article>
  );
}
