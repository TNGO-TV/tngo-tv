import { notFound } from "next/navigation";
import { AcademyCourseTemplate } from "../../course-template";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import type { AcademyLayoutInput } from "../../../lib/domain/academy-course-layout";

export default async function UpcomingCourse({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  if (!course) notFound();
  const input: AcademyLayoutInput = {
    title: course.title,
    accessModel: "free",
    paywallEnabled: false,
    modules: [{ title: "In preparation", position: 1 }],
    lessons: course.topics.map((title, index) => ({ title, moduleTitle: "In preparation", position: index + 1, previewAvailable: true, lessonType: "video" as const })),
  };
  return <AcademyCourseTemplate course={input} />;
}
