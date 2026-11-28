import { logError } from "../../../../lib/server/log";
import { notFound } from "next/navigation";
import AcademyCoursePage, {
  generateMetadata as publishedMetadata,
} from "../../courses/[slug]/page";
import { getPublishedAcademyCourse } from "../../courses/published-course";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import { Media, TeachBand } from "../../_ui/media";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  try {
    if (await getPublishedAcademyCourse(slug)) return publishedMetadata({ params });
  } catch (error) {
    if (!(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError")))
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
    if (!(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError")))
      logError("academy.upcoming.render", error);

    /* show the planned outline */
  }
  if (published) return <AcademyCoursePage params={params} />;
  return (
    <main className="taPage" data-academy="planned">
      <section className="taCourseHero">
        <Media />
        <div className="taCourseSide">
          <h1>{course.title}</h1>
        </div>
      </section>
      {course.topics.length > 0 && (
        <section className="taSection" aria-labelledby="course-outline">
          <header className="taHead">
            <h2 id="course-outline">Course outline</h2>
          </header>
          <ol className="taOutline">
            <li>
              <ol>
                {course.topics.map((topic) => (
                  <li key={topic}>
                    <span className="taTitle">{topic}</span>
                  </li>
                ))}
              </ol>
            </li>
          </ol>
        </section>
      )}
      <TeachBand />
    </main>
  );
}
