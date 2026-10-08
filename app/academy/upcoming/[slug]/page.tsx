import { CoursePlanPreview } from "../../course-plan-preview";
import Link from "next/link";
import AcademyCoursePage, { generateMetadata as publishedMetadata } from "../../courses/[slug]/page";
import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import { AcademyFooter } from "../../academy-components";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find(item => item.slug === slug);
  try { if(await getPublishedAcademyCourse(slug))return publishedMetadata({params}); } catch { /* Keep the announced plan metadata available. */ }
  return { title: `${course?.title ?? "Course unavailable"} | TNGO Academy` };
}

export default async function UpcomingCoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find(item => item.slug === slug);
  if (!course) notFound();
  let published=false;
  try { published=Boolean(await getPublishedAcademyCourse(slug)); } catch { /* Keep the announced plan available if catalogue access fails. */ }
  if(published)return <AcademyCoursePage params={params} />;
  return <main className="academyPage academyPlanPage">
    <section className="academySection">
      <div className="academyBreadcrumbs"><Link href="/academy">Academy</Link><span>→</span><b>{course.title}</b></div>
      <p className="eyebrow red">COURSE IN PREPARATION</p><h1>{course.title}</h1>
      <p>The course is being prepared. The trailer and lessons are not available to watch yet.</p>
    </section>
    <CoursePlanPreview title={course.title} topics={course.topics} />
    <AcademyFooter />
  </main>;
}
