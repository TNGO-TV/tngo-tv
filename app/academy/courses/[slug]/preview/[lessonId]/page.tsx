import { notFound } from "next/navigation";
import Link from "next/link";
import { formatLessonDuration, humanize } from "../../../../academy-components";
import "./preview.css";
import { getPublishedAcademyCourse } from "../../../../../../lib/server/academy-source";
import { requireCustomerUser } from "../../../../../customer-auth";
import { PreviewContent } from "./preview-content";
import { CourseVideo } from "../../../../course-video";
import { AcademyPageHead } from "../../../../_ui/course-card";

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
  const coursePath = `/academy/courses/${encodeURIComponent(course.slug)}`;
  const endpoint = `/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(lesson.id)}`;
  const outline = [...course.modules]
    .sort((a, b) => a.position - b.position)
    .flatMap((module) => [...module.lessons].sort((a, b) => a.position - b.position));
  const player =
    lesson.lessonType === "video" ? (
      <CourseVideo title={lesson.title} viewEndpoint={endpoint + "/view"} endpoint={endpoint} />
    ) : (
      <PreviewContent
        key={endpoint}
        courseId={course.id}
        lessonId={lesson.id}
        lessonType={lesson.lessonType}
        title={lesson.title}
      />
    );
  return (
    <main id="main-content" className="tv-surface">
      <AcademyPageHead
        crumbs={[
          { label: "Academy", href: "/academy" },
          { label: course.title, href: coursePath },
          { label: "Free lesson" },
        ]}
        eyebrow="Free lesson preview"
        title={course.title}
        lede={lesson.title}
      >
        <div className="tv-actions mt-6">
          <Link className="tv-btn-lime" href={coursePath}>
            View course
          </Link>
        </div>
      </AcademyPageHead>
      <section className="tv-section">
        <div className="tv-container grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div
            id="lesson-preview"
            tabIndex={-1}
            className="courseLessonPreview"
            aria-label={lesson.title}
          >
            {player}
          </div>
          <aside aria-labelledby="preview-outline">
            <h2 id="preview-outline" className="tv-eyebrow">
              Course content
            </h2>
            <ol className="pvOutline mt-3">
              {outline.map((item) => (
                <li key={item.id}>
                  {item.previewAvailable ? (
                    <Link
                      href={coursePath + "/preview/" + encodeURIComponent(item.id)}
                      aria-current={item.id === lesson.id ? "page" : undefined}
                    >
                      {item.title}
                    </Link>
                  ) : (
                    <span>{item.title}</span>
                  )}
                  <small>
                    {[humanize(item.lessonType), formatLessonDuration(item.durationMs)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      </section>
    </main>
  );
}
