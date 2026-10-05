import { notFound } from "next/navigation";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import CourseTemplate from "../../course-template";
import "../../course-template.css";

export default async function UpcomingCourse({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  if (!course) notFound();
  return (
    <CourseTemplate
      title={course.title}
      access="free"
      milestone="In preparation"
      units={course.topics.map((title) => ({ title, kind: "lesson" as const }))}
      hiddenCount={0}
    />
  );
}
