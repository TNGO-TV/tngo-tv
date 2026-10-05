import { notFound } from "next/navigation";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import { AcademyCourseTemplate } from "../../course-template";

export default async function UpcomingCourse({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  if (!course) notFound();
  return (
    <AcademyCourseTemplate
      course={{
        title: course.title,
        accessModel: "free",
        paywallEnabled: false,
        modules: [{ title: "In preparation", position: 1 }],
        lessons: course.topics.map((title, index) => ({
          title,
          moduleTitle: "In preparation",
          position: index + 1,
          previewAvailable: true,
          lessonType: "video" as const,
        })),
      }}
    />
  );
}
