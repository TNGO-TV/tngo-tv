import Link from "next/link";
import { notFound } from "next/navigation";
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
  return <main className="academyPage academyPlanPage">
    <section className="academySection">
      <div className="academyBreadcrumbs"><Link href="/academy">Academy</Link><span>→</span>{slug === "firearms-101" && <><Link href="/academy/firearms-101">Firearms 101</Link><span>→</span></>}<b>{course.title}</b></div>
      <p className="eyebrow red">COURSE IN PREPARATION</p><h1>{course.title}</h1>
      <p>The course is being prepared. The trailer and lessons are not available to watch yet.</p>
      <nav className="watchChannels" aria-label="Course plan sections"><a href="#outline">Course outline</a><a href="#essentials">Essentials</a><a href="#tools">Recommended tools</a></nav>
    </section>
    <section className="academySection" id="outline"><h2>Course outline</h2>{course.topics.length ? <ol>{course.topics.map((topic,index) => <li id={`topic-${index+1}`} key={topic}><h3>{topic}</h3><p>Lesson video in preparation.</p></li>)}</ol> : <p>The lesson outline will be added here as the course is prepared.</p>}</section>
    <section className="academySection" id="essentials"><h2>Essentials</h2><p>Course requirements will be listed here before enrolment opens.</p></section>
    <section className="academySection" id="tools"><h2>Recommended tools</h2><p>The course’s recommended tools will be added here after review.</p><Link className="academyTextLink" href={slug === "firearms-101" ? "/academy/firearms-101" : "/academy"}>Back to {slug === "firearms-101" ? "Firearms 101" : "Academy"} →</Link></section>
    <AcademyFooter />
  </main>;
}
