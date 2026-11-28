import { notFound } from "next/navigation";
import Link from "next/link";
import { getPublishedAcademyCourse } from "../../../../../../lib/server/academy-source";
import { requireCustomerUser } from "../../../../../customer-auth";
import { PreviewContent } from "./preview-content";
import { CourseVideo } from "../../../../course-video";

export default async function PreviewLesson({
  params,
}: {
  params: Promise<{ slug: string; lessonId: string }>;
}) {
  const { slug, lessonId } = await params;
  const course = await getPublishedAcademyCourse(slug);
  const lesson = course?.modules
    .flatMap((module) => module.lessons)
    .find((item) => item.id === lessonId && item.previewAvailable);
  if (!course || !lesson) notFound();
  if (!lesson.isIntro && lesson.requiresSignIn)
    await requireCustomerUser(
      `/academy/courses/${encodeURIComponent(slug)}/preview/${encodeURIComponent(lessonId)}`,
    );
  return (
    <main className="taPage acLesson">
      <Link className="taMore" href={`/academy/courses/${encodeURIComponent(slug)}`}>
        {course.title}
      </Link>
      <h1>{lesson.title}</h1>
      {lesson.lessonType === "video" && (
        <CourseVideo
          title={lesson.title}
          viewEndpoint={`/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(lessonId)}/view`}
          endpoint={`/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(lessonId)}`}
        />
      )}
      {lesson.lessonType !== "video" && (
        <PreviewContent
          courseId={course.id}
          lessonId={lessonId}
          lessonType={lesson.lessonType}
          title={lesson.title}
        />
      )}
    </main>
  );
}
