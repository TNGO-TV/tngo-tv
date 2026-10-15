import { CourseVideo } from "../../course-video";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { readPublishedElearningCourse } from "../../../../lib/server/academy-elearning";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { getCustomerUser } from "../../../customer-auth";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import {
  AcademyFooter,
  accessLabel,
  formatCourseDuration,
  formatLessonDuration,
  humanize,
} from "../../academy-components";
import { AcademyCoursePaywall } from "../../course-paywall";

export const dynamic = "force-dynamic";

type CoursePageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await getPublishedAcademyCourse(slug);
  if (!course) return { title: "Course unavailable | TNGO Academy" };
  return {
    title: course.title + " | TNGO Academy",
    description: course.shortDescription || course.description,
  };
}

export default async function AcademyCoursePage({ params }: CoursePageProps) {
  const { slug } = await params;
  const [course, user, elearning] = await Promise.all([
    getPublishedAcademyCourse(slug),
    getCustomerUser(),
    readPublishedElearningCourse(slug),
  ]);
  if (!course) notFound();
  const access = user ? await getAcademyCourseAccess(course.id, user.accountUserId, user.email) : null;

  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  const description = course.description.trim() || course.shortDescription.trim();
  const modules = [...course.modules].sort((a, b) => a.position - b.position);
  const channelPath = course.academyChannelSlug === "firearms-101"
    ? "/academy/firearms-101"
    : "/academy";

  return (
    <main className="academyPage academyCoursePage">
      <section className="academyCourseHero">
        <div className="academyBreadcrumbs">
          <Link href="/academy">Academy</Link><span>→</span>
          <Link href={channelPath}>{course.academyChannelName}</Link><span>→</span>
          <b>{course.title}</b>
        </div>
        <div className="academyCourseHeroGrid">
          <div className="academyCourseHeroArt">
            {course.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={course.coverUrl} alt="" />
            ) : (
              <div aria-hidden="true"><span>{course.academyChannelName}</span><strong>ACADEMY COURSE</strong></div>
            )}
          </div>
          <div className="academyCourseHeroCopy">
            <p className="eyebrow red">{course.academyChannelName}</p>
            <h1>{course.title}</h1>
            {elearning && elearning.slug === course.slug ? <p className="academyElearningRecord">Course record · Odoo eLearning</p> : null}
            {course.shortDescription && <p className="academyCourseDek">{course.shortDescription}</p>}
            <div className="academyCourseMeta">
              {course.level && <span><small>Level</small>{humanize(course.level)}</span>}
              {course.lessonCount > 0 && <span><small>Lessons</small>{course.lessonCount}</span>}
              {duration && <span><small>Estimated time</small>{duration}</span>}
              <span><small>Access</small>{accessLabel(course)}</span>
            </div>
            {course.instructorName && <p className="academyCourseInstructor"><small>Instructor</small>{course.instructorPath ? <Link href={course.instructorPath}>{course.instructorName}</Link> : course.instructorName}</p>}
            <a className="academyJoinButton" href="#course-access">{access ? "Continue learning" : course.accessModel === "free" ? "Join this class" : "Unlock this class"}</a>
          </div>
        </div>
      </section>

      <section className="academyCourseContent">
        <article className="academyCourseOverview">
          <p className="eyebrow red">ABOUT THIS COURSE</p>
          <h2>Course overview.</h2>
          {description
            ? <p>{description}</p>
            : <p>Additional course information has not been published.</p>}
          {course.outcomes.length > 0 && (
            <div className="academyDetailBlock">
              <h3>What the course covers</h3>
              <ul>{course.outcomes.map((outcome) => <li key={outcome}>{outcome}</li>)}</ul>
            </div>
          )}
          {course.audience && <div className="academyDetailBlock"><h3>Who it is for</h3><p>{course.audience}</p></div>}
          {course.essentials && <div className="academyDetailBlock"><h3>Essentials</h3><p style={{ whiteSpace: "pre-line" }}>{course.essentials}</p></div>}
          {course.recommendedTools && <div className="academyDetailBlock"><h3>Recommended Tools</h3><p style={{ whiteSpace: "pre-line" }}>{course.recommendedTools}</p></div>}
          {course.prerequisites && <div className="academyDetailBlock"><h3>Prerequisites</h3><p>{course.prerequisites}</p></div>}
        </article>

        <AcademyCoursePaywall course={course} signedIn={Boolean(user)} hasAccess={Boolean(access)} />
      </section>

      {course.hasTrailer && <section className="academyCurriculum"><h2>Course trailer</h2><CourseVideo title={`${course.title} — trailer`} endpoint={`/api/academy/trailers/${encodeURIComponent(course.slug)}`} /></section>}
      <section className="academyCurriculum" aria-labelledby="academy-curriculum-heading">
        <div className="academySectionHead">
          <div><p className="eyebrow red">COURSE OUTLINE</p><h2 id="academy-curriculum-heading">Published lessons.</h2></div>
          <p>{course.lessonCount > 0
            ? course.lessonCount + " lesson" + (course.lessonCount === 1 ? "" : "s") + " in this course"
            : "No lesson count is published"}</p>
        </div>
        {modules.length === 0 ? (
          <div className="academyEmpty academyCurriculumEmpty">
            <span className="academyEmptyMark" aria-hidden="true"><i /><i /><i /></span>
            <div><p>COURSE OUTLINE</p><h3>The lesson outline is not published yet.</h3><div>Return when the course record includes an approved module and lesson structure.</div></div>
          </div>
        ) : (
          <div className="academyModuleList">
            {modules.map((module, moduleIndex) => {
              const lessons = [...module.lessons].sort((a, b) => a.position - b.position);
              return (
                <article className="academyModule" key={module.id}>
                  <header>
                    <span>{String(moduleIndex + 1).padStart(2, "0")}</span>
                    <div><small>MODULE</small><h3>{module.title}</h3>{module.summary && <p>{module.summary}</p>}</div>
                  </header>
                  {lessons.length > 0 ? (
                    <ol>
                      {lessons.map((lesson, lessonIndex) => {
                        const lessonDuration = formatLessonDuration(lesson.durationMs);
                        return (
                          <li key={lesson.id}>
                            <span>{String(lessonIndex + 1).padStart(2, "0")}</span>
                            <div><small>{humanize(lesson.lessonType)}</small><h4>{lesson.title}</h4>{lesson.description && <p>{lesson.description}</p>}</div>
                            {lessonDuration && <time>{lessonDuration}</time>}
                            <Link className={access ? "isPreview" : "isLocked"} href={access ? `/academy/learn/${encodeURIComponent(course.id)}?lesson=${encodeURIComponent(lesson.id)}` : "#course-access"}>
                              {access ? "Open lesson →" : <><i aria-hidden="true">▣</i> {course.accessModel === "free" ? "Join to open" : "Unlock class"}</>}
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  ) : <p className="academyModuleEmpty">No lessons are published in this module.</p>}
                </article>
              );
            })}
          </div>
        )}
      </section>
      <AcademyFooter />
    </main>
  );
}
