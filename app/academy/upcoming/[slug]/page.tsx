import { notFound } from "next/navigation";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import "../../academy-broadcast.css";

export default async function UpcomingCourse({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  if (!course) notFound();
  return (
    <main className="tngoAcademyBroadcast">
      <section className="tngoAcademyFrame" aria-label={course.title}>
        <p className="tngoAcademyIdent">TNGO ACADEMY</p>
        <h1>{course.title}</h1>
        <p className="tngoAcademyLine">In preparation. One milestone opens when the programme is ready. The record stays in Odoo.</p>
        <div className="tngoAcademyLower">
          {course.topics.length === 0 ? <span>No recorded lessons yet.</span> : course.topics.map((title) => <span key={title}>{title}</span>)}
          <a href="/academy">Back to Academy</a>
        </div>
      </section>
    </main>
  );
}
