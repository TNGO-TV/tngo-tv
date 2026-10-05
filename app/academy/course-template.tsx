export type CourseAccess = "free" | "free-until" | "paid";
export type CourseUnit = { title: string; kind: "lesson" | "quiz" };

export default function CourseTemplate({
  title,
  access,
  freeUntil,
  milestone,
  units,
}: {
  title: string;
  access: CourseAccess;
  freeUntil?: number;
  milestone: string;
  units: readonly CourseUnit[];
}) {
  const visible = units.slice(0, 3);
  return (
    <article className="academyCourse">
      <header>
        <p>TNGO ACADEMY</p>
        <h1>{title}</h1>
        <p>{access === "free" ? "Free course" : access === "free-until" ? `Free through episode ${freeUntil}` : "Paid course"}</p>
      </header>
      <section>
        <h2>{milestone}</h2>
        <ol className="academyCourseRow">
          {visible.map((unit) => (
            <li key={unit.title}><span>{unit.kind}</span><strong>{unit.title}</strong></li>
          ))}
        </ol>
        {units.length > visible.length ? <p>Later episodes stay behind this milestone.</p> : null}
      </section>
    </article>
  );
}
