import { notFound } from "next/navigation";
import CourseTemplate, { type CourseUnit } from "../../course-template";
import "../../course-template.css";

const courses: Record<string, { title: string; access: "free" | "free-until" | "paid"; freeUntil?: number; milestone: string; units: CourseUnit[] }> = {
  "firearms-101": { title: "Firearms 101", access: "free", milestone: "Start", units: [{ title: "Safe Storage", kind: "lesson" }, { title: "Responsible Ownership", kind: "lesson" }, { title: "Critical Gun Care", kind: "lesson" }] },
  "reloading-beginner": { title: "Reloading \u2013 Beginner", access: "free-until", freeUntil: 1, milestone: "First episode", units: [{ title: "Opening", kind: "lesson" }] },
  "get-prs-ready": { title: "Get PRS Ready", access: "paid", milestone: "First episode", units: [{ title: "Opening", kind: "lesson" }] },
  "be-prepared-protecting-your-castle": { title: "Be Prepared: Protecting Your Castle", access: "free", milestone: "Check", units: [{ title: "Check", kind: "quiz" }] },
};

export default async function UpcomingCourse({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = courses[slug];
  if (!course) notFound();
  return <CourseTemplate {...course} />;
}
