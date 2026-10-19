import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academyChannelBySlug, academyChannelPath } from "../../../../lib/domain/academy-layout";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { getCustomerUser } from "../../../customer-auth";
import { formatCourseDuration, formatLessonDuration, humanize } from "../../academy-components";
import { CourseVideo } from "../../course-video";
import { AcademyCoursePaywall } from "../../course-paywall";
import { Media } from "../../_ui/media";

export const dynamic = "force-dynamic";

type CoursePageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await getPublishedAcademyCourse(slug);
  if (!course) return { title: "Academy | TNGO TV" };
  return { title: course.title + " | TNGO Academy", description: course.shortDescription || undefined };
}

export default async function AcademyCoursePage({ params }: CoursePageProps) {
  const { slug } = await params;
  const [course, user] = await Promise.all([getPublishedAcademyCourse(slug), getCustomerUser()]);
  if (!course) notFound();
  const access = user ? await getAcademyCourseAccess(course.id, user.accountUserId, user.email) : null;
  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  const description = course.description.trim() || course.shortDescription.trim();
  const modules = [...course.modules].sort((a, b) => a.position - b.position);
  const channelPath = academyChannelBySlug(course.academyChannelSlug) ? academyChannelPath(course.academyChannelSlug) : "/academy";
  const facts = [course.level ? humanize(course.level) : null, course.lessonCount > 0 ? `${course.lessonCount} lesson${course.lessonCount === 1 ? "" : "s"}` : null, duration].filter(Boolean);
  const lessonHref = (lessonId: string) => access ? `/academy/learn/${encodeURIComponent(course.id)}?lesson=${encodeURIComponent(lessonId)}` : "#course-access";
  const details: Array<[string, string]> = [["Who it’s for", course.audience], ["Essentials", course.essentials], ["Tools", course.recommendedTools], ["Prerequisites", course.prerequisites]];

  return (
    <main className="taPage" data-academy="course">
      <section className="taCourseHero">
        <Media src={course.coverUrl} />
        <div className="taCourseSide">
          <Link className="taMore" href={channelPath}>{course.academyChannelName}</Link>
          <h1>{course.title}</h1>
          {facts.length > 0 && <p className="taMeta">{facts.join(" · ")}</p>}
          {course.instructorName && <p className="taMeta">{course.instructorPath ? <Link href={course.instructorPath}>{course.instructorName}</Link> : course.instructorName}</p>}
          <AcademyCoursePaywall course={course} signedIn={Boolean(user)} hasAccess={Boolean(access)} />
        </div>
      </section>
      {course.hasTrailer && (
        <section className="taSection" aria-labelledby="course-trailer">
          <header className="taHead"><h2 id="course-trailer">Course trailer</h2></header>
          <CourseVideo title={`${course.title} — trailer`} endpoint={`/api/academy/trailers/${encodeURIComponent(course.slug)}`} />
        </section>
      )}
      {(description || course.outcomes.length > 0) && (
        <section className="taSection taProse" aria-labelledby="course-about">
          <header className="taHead"><h2 id="course-about">About the course</h2></header>
          {description && <p>{description}</p>}
          {course.outcomes.length > 0 && <ul>{course.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>}
          {details.filter(([, value]) => value.trim()).map(([label, value]) => <div key={label}><h3>{label}</h3><p>{value}</p></div>)}
        </section>
      )}
      {modules.length > 0 && (
        <section className="taSection" aria-labelledby="course-outline">
          <header className="taHead"><h2 id="course-outline">Course outline</h2></header>
          <ol className="taOutline">
            {modules.map((module) => (
              <li key={module.id}>
                <h3>{module.title}</h3>
                <ol>
                  {[...module.lessons].sort((a, b) => a.position - b.position).map((lesson) => {
                    const lessonDuration = formatLessonDuration(lesson.durationMs);
                    return (
                      <li key={lesson.id}>
                        <span className="taTitle">{lesson.title}</span>
                        {lessonDuration && <time className="taMeta">{lessonDuration}</time>}
                        <Link className="taMore" href={lessonHref(lesson.id)}>{access ? "Open" : course.accessModel === "free" ? "Join" : "Unlock"}</Link>
                      </li>
                    );
                  })}
                </ol>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}
