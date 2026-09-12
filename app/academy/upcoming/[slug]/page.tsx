import { CoursePlanPreview } from "../../course-plan-preview";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { plannedAcademyCourses } from "../../../../lib/domain/academy-planned";
import { AcademyFooter } from "../../academy-components";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find(item => item.slug === slug);
  return { title: `${course?.title ?? "Course unavailable"} | TNGO Academy` };
}

export default async function UpcomingCoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = plannedAcademyCourses.find(item => item.slug === slug);
  if (!course) notFound();
  let published=false;
  try { published=Boolean(await getPublishedAcademyCourse(slug)); } catch { /* Keep the announced plan available if catalogue access fails. */ }
  if(published)redirect(`/academy/courses/${encodeURIComponent(slug)}`);
  return <main className="academyPage academyPlanPage">
    <section className="academySection">
      <div className="academyBreadcrumbs"><Link href="/academy">Academy</Link><span>→</span>{slug === "firearms-101" && <><Link href="/academy/firearms-101">Firearms 101</Link><span>→</span></>}<b>{course.title}</b></div>
      <p className="eyebrow red">COURSE IN PREPARATION</p><h1>{course.title}</h1>
      <p>The course is being prepared. The trailer and lessons are not available to watch yet.</p>
    </section>
    <CoursePlanPreview title={course.title} topics={course.topics} />
    <AcademyFooter />
  </main>;
}
