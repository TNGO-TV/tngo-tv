import { logError } from "../../../../lib/server/log";
import { notFound } from "next/navigation";
import AcademyCoursePage, {
  generateMetadata as publishedMetadata,
} from "../../courses/[slug]/page";
import { getPublishedAcademyCourse } from "../../courses/published-course";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import { AcademyPageHead } from "../../_ui/course-card";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  try {
    if (await getPublishedAcademyCourse(slug)) return publishedMetadata({ params });
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("academy.upcoming.metadata", error);

    /* fall back to the planned title */
  }
  return { title: `${course?.title ?? "Academy"} | TNGO Academy` };
}

export default async function UpcomingCoursePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  if (!course) notFound();
  let published = false;
  try {
    published = Boolean(await getPublishedAcademyCourse(slug));
  } catch (error) {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("academy.upcoming.render", error);

    /* show the planned outline */
  }
  if (published) return <AcademyCoursePage params={params} />;
  return (
    <main id="main-content" className="tv-surface">
      <AcademyPageHead
        crumbs={[{ label: "Academy", href: "/academy" }, { label: course.title }]}
        eyebrow="Planned course"
        title={course.title}
      />
      {course.topics.length > 0 && (
        <section className="tv-section" aria-labelledby="course-outline">
          <div className="tv-container">
            <h2 id="course-outline" className="tv-h2">
              Course outline
            </h2>
            <ol className="mt-6 grid gap-2">
              {course.topics.map((topic) => (
                <li key={topic} className="tv-panel text-sm font-semibold text-white">
                  {topic}
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}
    </main>
  );
}
