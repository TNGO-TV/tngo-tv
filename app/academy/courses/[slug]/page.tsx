import React from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academyChannelBySlug, academyChannelPath } from "../../../../lib/domain/academy-layout";
import { getPublishedAcademyCourse, listPublishedAcademyCourses } from "../../../../lib/server/academy-source";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { getCustomerUser } from "../../../customer-auth";
import { formatCourseDuration, formatLessonDuration, humanize } from "../../academy-components";
import { CourseVideo } from "../../course-video";
import { AcademyCoursePaywall } from "../../course-paywall";
import { CourseCard } from "../../_ui/course-card";


export const dynamic = "force-dynamic";

const readCourse = React.cache((slug: string) => getPublishedAcademyCourse(slug));
type CoursePageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await readCourse(slug);
  if (!course) return { title: "Academy | TNGO TV" };
  return { title: course.title + " | TNGO Academy", description: course.shortDescription || undefined };
}

export default async function AcademyCoursePage({ params }: CoursePageProps) {
  const { slug } = await params;
  const [course, user] = await Promise.all([readCourse(slug), getCustomerUser()]);
  if (!course) notFound();
  const [access, channelCourses] = await Promise.all([
    user ? getAcademyCourseAccess(course.id, user.accountUserId, user.email) : null,
    listPublishedAcademyCourses(course.academyChannelSlug),
  ]);
  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  const description = course.description.trim() || course.shortDescription.trim();
  const modules = [...course.modules].sort((a, b) => a.position - b.position);
  const channelPath = academyChannelBySlug(course.academyChannelSlug) ? academyChannelPath(course.academyChannelSlug) : "/academy";
  const facts = [course.level ? humanize(course.level) : null, course.lessonCount > 0 ? `${course.lessonCount} lesson${course.lessonCount === 1 ? "" : "s"}` : null, duration].filter(Boolean);
  const allLessons = modules.flatMap((module) => module.lessons);
  const intro = allLessons.find((lesson) => lesson.isIntro);
  const firstLesson = allLessons.find((lesson) => !lesson.isIntro);
  const previewHref = (lessonId: string) => `/academy/courses/${encodeURIComponent(course.slug)}/preview/${encodeURIComponent(lessonId)}`;
  const lessonHref = (lessonId: string) => access ? `/academy/learn/${encodeURIComponent(course.id)}?lesson=${encodeURIComponent(lessonId)}` : allLessons.find((lesson) => lesson.id === lessonId)?.previewAvailable ? previewHref(lessonId) : "#course-access";
  const related = channelCourses.filter((item) => item.id !== course.id);

  return (
    <main className="taPage acLight" data-academy="course">
      <div className="acSales">
      <div className="acSalesMain">
        <header className="acSalesTitle">
          {course.academyChannelName && <Link className="taMore" href={channelPath}>{course.academyChannelName}</Link>}
          <h1>{course.title}</h1>
          {course.shortDescription && <p>{course.shortDescription}</p>}
          {facts.length > 0 && <p className="taMeta">{facts.join(" · ")}</p>}
          {course.instructorName && <p className="taMeta">{course.instructorPath ? <Link href={course.instructorPath}>{course.instructorName}</Link> : course.instructorName}</p>}
        </header>
      {course.outcomes.length > 0 && <section className="taSection taProse"><h2>What you’ll learn</h2><ul>{course.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul></section>}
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
                        <Link className="taMore" href={lessonHref(lesson.id)}>{lesson.previewAvailable ? "Free" : access ? "Open" : course.accessModel === "free" ? "Join" : "Unlock"}</Link>
                      </li>
                    );
                  })}
                </ol>
              </li>
            ))}
          </ol>
        </section>
      )}
      {course.prerequisites && <section className="taSection taProse"><h2>Requirements</h2><p>{course.prerequisites}</p></section>}
      {description && <section className="taSection taProse"><h2>About the course</h2><p>{description}</p></section>}
      {course.instructorName && <section className="taSection"><h2>Instructor</h2>{course.instructorPath ? <Link href={course.instructorPath}>{course.instructorName}</Link> : <h3>{course.instructorName}</h3>}</section>}
      {course.reviews && course.reviews.length > 0 && <section className="taSection"><h2>Reviews</h2>{course.reviews.map((review) => <article key={review.id}><strong>{review.rating} / 5</strong>{review.author && <h3>{review.author}</h3>}{review.feedback && <p>{review.feedback}</p>}</article>)}</section>}
      {course.faq && course.faq.length > 0 && <section className="taSection"><h2>FAQ</h2>{course.faq.map((item) => <details key={item.question}><summary>{item.question}</summary><p>{item.answer}</p></details>)}</section>}
      </div>
      <aside className="acBuyCard" aria-label="Buy course">
        {intro && <section aria-label="Watch intro · free"><CourseVideo title={intro.title} viewEndpoint={`/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(intro.id)}/view`} endpoint={`/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(intro.id)}`} /><span className="taMeta">Watch intro · free</span></section>}
        {!intro && course.hasTrailer && <CourseVideo title={course.title} endpoint={`/api/academy/trailers/${encodeURIComponent(course.slug)}`} />}
        {firstLesson?.previewAvailable && <Link className="taBtn isGhost" href={previewHref(firstLesson.id)}>Watch lesson 1 free</Link>}
        <AcademyCoursePaywall course={course} signedIn={Boolean(user)} hasAccess={Boolean(access)} />
      </aside>
      </div>
      {related.length > 0 && <section className="taSection"><h2>More courses</h2><div className="acCourseRow" tabIndex={0} style={{ "--ac-cards": related.length } as React.CSSProperties}>{related.map((item) => <CourseCard key={item.id} course={item} />)}</div></section>}
      <div className="acMobileBuy"><AcademyCoursePaywall course={course} signedIn={Boolean(user)} hasAccess={Boolean(access)} anchorId="course-access-mobile" /></div>
    </main>
  );
}
