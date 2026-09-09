import { CourseVideo } from "../../course-video";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublishedAcademyCourse } from "../../../../lib/server/academy-public";
import { getCustomerUser } from "../../../customer-auth";
import { customerSignInPath } from "../../../../lib/auth/customer";
import {
  AcademyFooter,
  accessLabel,
  formatCourseDuration,
  formatLessonDuration,
  humanize,
} from "../../academy-components";
import { AcademyEnrollmentAction } from "../../enrollment-action";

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
  const [course, user] = await Promise.all([
    getPublishedAcademyCourse(slug),
    getCustomerUser(),
  ]);
  if (!course) notFound();

  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  const description = course.description.trim() || course.shortDescription.trim();
  const modules = [...course.modules].sort((a, b) => a.position - b.position);
  const channelPath = course.academyChannelSlug === "firearms-101"
    ? "/academy/firearms-101"
    : "/academy";

  return (
    <main className="academyPage">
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
            {course.shortDescription && <p className="academyCourseDek">{course.shortDescription}</p>}
            <div className="academyCourseMeta">
              {course.level && <span><small>Level</small>{humanize(course.level)}</span>}
              {course.lessonCount > 0 && <span><small>Lessons</small>{course.lessonCount}</span>}
              {duration && <span><small>Estimated time</small>{duration}</span>}
              <span><small>Access</small>{accessLabel(course)}</span>
            </div>
            {course.instructorName && <p className="academyCourseInstructor"><small>Instructor</small>{course.instructorName}</p>}
            <AcademyEnrollmentAction
              accessModel={course.accessModel}
              courseId={course.id}
              signedIn={Boolean(user)}
              testCheckoutAvailable={course.testCheckoutAvailable}
              signInHref={customerSignInPath(`/academy/courses/${encodeURIComponent(slug)}`)}
            />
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

        <aside className="academyAccessPanel">
          <span>COURSE ACCESS</span>
          <strong>{accessLabel(course)}</strong>
          <p>{course.accessModel === "free"
            ? "Join with a signed-in account to begin and keep verified lesson progress."
            : course.testCheckoutAvailable
              ? "Stripe test checkout is available for validation. It cannot make a real charge. Access is granted only after a verified test payment event."
              : "Test checkout has not been activated for this course. Real payments remain disabled."}</p>
          <Link href="/academy/library">Check my access <b>→</b></Link>
        </aside>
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
                            <b className={lesson.previewAvailable ? "isPreview" : "isLocked"}>
                              {lesson.previewAvailable ? "Preview available" : <><i aria-hidden="true">▣</i> Course access</>}
                            </b>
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
