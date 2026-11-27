import React from "react";
import { notFound } from "next/navigation";
import AcademyCoursePage, { generateMetadata as publishedMetadata } from "../../courses/[slug]/page";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import { Media, TeachBand } from "../../_ui/media";

const readCourse = React.cache(getPublishedAcademyCourse);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  try { if (await readCourse(slug)) return publishedMetadata({ params }); } catch { /* fall back to the planned title */ }
  return { title: `${course?.title ?? "Academy"} | TNGO Academy` };
}

export default async function UpcomingCoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find((item) => item.slug === slug);
  if (!course) notFound();
  let published = false;
  try { published = Boolean(await readCourse(slug)); } catch { /* show the planned outline */ }
  if (published) return <AcademyCoursePage params={params} />;
  return (
    <main className="taPage" data-academy="planned">
      <section className="taCourseHero">
        <Media />
        <div className="taCourseSide"><h1>{course.title}</h1></div>
      </section>
      {course.topics.length > 0 && (
        <section className="taSection" aria-labelledby="course-outline">
          <header className="taHead"><h2 id="course-outline">Course outline</h2></header>
          <ol className="taOutline"><li><ol>{course.topics.map((topic) => <li key={topic}><span className="taTitle">{topic}</span></li>)}</ol></li></ol>
        </section>
      )}
      <TeachBand />
    </main>
  );
}
