import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { academyChannelBySlug, academyChannelPath } from "../../../../lib/domain/academy-layout";
import { getPublishedAcademyCourse } from "../published-course";
import { listPublishedAcademyCourses } from "../../../../lib/server/academy-source";
import { getAcademyCourseAccess } from "../../../../lib/server/academy-course-access";
import { getCustomerUser } from "../../../customer-auth";
import { formatCourseDuration, formatLessonDuration, humanize } from "../../academy-components";
import { CourseVideo } from "../../course-video";
import { AcademyCoursePaywall } from "../../course-paywall";
import { CourseCover, CourseGrid } from "../../_ui/course-card";
import { PageHead } from "../../../ui/page-head";
import "./detail.css";
import { ExpandCourseSections } from "./expand-course-sections";

export const dynamic = "force-dynamic";

type CoursePageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: CoursePageProps): Promise<Metadata> {
  const { slug } = await params;
  const course = await getPublishedAcademyCourse(slug);
  if (!course) return { title: "Academy | TNGO TV" };
  return {
    title: course.title + " | TNGO Academy",
    description: course.shortDescription || undefined,
  };
}

export default async function AcademyCoursePage({ params }: CoursePageProps) {
  const { slug } = await params;
  const [course, user] = await Promise.all([getPublishedAcademyCourse(slug), getCustomerUser()]);
  if (!course) notFound();
  const [access, channelCourses] = await Promise.all([
    user ? getAcademyCourseAccess(course.id, user.accountUserId, user.email) : null,
    listPublishedAcademyCourses(course.academyChannelSlug),
  ]);
  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  const description = course.description.trim() || course.shortDescription.trim();
  const orderedModules = [...course.modules].sort((a, b) => a.position - b.position);
  const modules = orderedModules.map((module) => ({
    ...module,
    lessons: [...module.lessons].sort((a, b) => a.position - b.position),
  }));
  const channelPath = academyChannelBySlug(course.academyChannelSlug)
    ? academyChannelPath(course.academyChannelSlug)
    : "/academy";
  const facts = [
    course.level ? humanize(course.level) : null,
    course.lessonCount > 0
      ? `${course.lessonCount} lesson${course.lessonCount === 1 ? "" : "s"}`
      : null,
    duration,
  ].filter(Boolean);
  const allLessons = modules.flatMap((module) => module.lessons);
  const quizCount = allLessons.filter((lesson) => lesson.lessonType === "quiz").length;
  const videos = allLessons.filter((lesson) => lesson.lessonType === "video");
  const videoDuration =
    videos.length && videos.every((lesson) => (lesson.durationMs ?? 0) > 0)
      ? formatLessonDuration(videos.reduce((sum, lesson) => sum + (lesson.durationMs ?? 0), 0))
      : null;
  const intro = allLessons.find((lesson) => lesson.isIntro);
  const firstLesson = allLessons.find((lesson) => !lesson.isIntro);
  const previewHref = (lessonId: string) =>
    `/academy/courses/${encodeURIComponent(course.slug)}/preview/${encodeURIComponent(lessonId)}`;
  const lessonAction = access ? "Open" : course.accessModel === "free" ? "Join" : "Unlock";
  const lessonHref = (lesson: (typeof allLessons)[number]) =>
    access
      ? `/academy/learn/${encodeURIComponent(course.id)}?lesson=${encodeURIComponent(lesson.id)}`
      : lesson.previewAvailable
        ? previewHref(lesson.id)
        : "#course-access";
  const related = channelCourses.filter((item) => item.id !== course.id);

  const reviews = course.reviews ?? [];
  const average = reviews.length
    ? reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length
    : null;
  const plural = (count: number, word: string, many = word + "s") =>
    `${count} ${count === 1 ? word : many}`;
  const includes = [
    course.lessonCount > 0 && plural(course.lessonCount, "lesson"),
    videoDuration && `${videoDuration} of video`,
    quizCount > 0 && plural(quizCount, "quiz", "quizzes"),
    course.downloadCount && plural(course.downloadCount, "download"),
  ].filter(Boolean) as string[];
  const tabs = [
    ["course-outcomes", "Overview", course.outcomes.length > 0],
    ["course-curriculum", "Course content", true],
    ["course-instructor", "Instructor", Boolean(course.instructorName)],
    ["course-reviews", "Reviews", true],
    ["course-faq", "FAQ", Boolean(course.faq?.length)],
  ] as const;
  const introEndpoint = intro
    ? `/api/academy/courses/${encodeURIComponent(course.id)}/preview/${encodeURIComponent(intro.id)}`
    : null;

  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PageHead
        crumbs={[
          { label: "Academy", href: "/academy" },
          { label: course.academyChannelName || "Channel", href: channelPath },
          { label: course.title },
        ]}
        eyebrow={course.academyChannelName || "Academy"}
        title={course.title}
        lede={course.shortDescription || undefined}
      >
        <p className="tv-mono mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-tv-muted">
          {course.instructorName ? <span>{course.instructorName}</span> : null}
          {facts.length ? <span>{facts.join(" · ")}</span> : null}
          {average !== null ? (
            <span>
              {average.toFixed(1)} / 5 · {plural(reviews.length, "review")}
            </span>
          ) : null}
        </p>
      </PageHead>
      <div className="tv-container py-10">
        <div className="cdGrid">
          <div>
            <nav className="cdTabs" aria-label="Course sections">
              {tabs
                .filter(([, , shown]) => shown)
                .map(([anchor, label]) => (
                  <a key={anchor} href={"#" + anchor}>
                    {label}
                  </a>
                ))}
            </nav>
            {course.outcomes.length ? (
              <section id="course-outcomes" className="cdBlock" aria-labelledby="outcomes-title">
                <h2 id="outcomes-title" className="tv-h2">
                  What you will learn
                </h2>
                <ul className="cdOutcomes">
                  {course.outcomes.map((outcome, index) => (
                    <li key={index}>{outcome}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            <section id="course-curriculum" className="cdBlock" aria-labelledby="curriculum-title">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 id="curriculum-title" className="tv-h2">
                    Course content
                  </h2>
                  <p className="tv-mono mt-2 text-xs text-tv-muted">
                    {[
                      plural(modules.length, "section"),
                      plural(course.lessonCount, "lesson"),
                      duration,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {modules.length > 1 ? <ExpandCourseSections /> : null}
              </div>
              {modules.length ? (
                <div className="cdModules">
                  {modules.map((module, index) => (
                    <details key={module.id} open={index === 0}>
                      <summary>{module.title}</summary>
                      <ul>
                        {module.lessons.map((lesson) => (
                          <li key={lesson.id}>
                            <span>{lesson.title}</span>
                            <small>{formatLessonDuration(lesson.durationMs)}</small>
                            <Link href={lessonHref(lesson)}>
                              {lesson.previewAvailable ? "Free" : lessonAction}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </details>
                  ))}
                </div>
              ) : (
                <p className="tv-empty mt-4">Lessons are being added to this course.</p>
              )}
            </section>
            {course.prerequisites ? (
              <section className="cdBlock" aria-labelledby="prerequisites-title">
                <h2 id="prerequisites-title" className="tv-h2">
                  Before you start
                </h2>
                <p className="cdText">{course.prerequisites}</p>
              </section>
            ) : null}
            {description ? (
              <section className="cdBlock" aria-labelledby="description-title">
                <h2 id="description-title" className="tv-h2">
                  About this course
                </h2>
                <p className="cdText">{description}</p>
              </section>
            ) : null}
            {course.instructorName ? (
              <section
                id="course-instructor"
                className="cdBlock"
                aria-labelledby="instructor-title"
              >
                <h2 id="instructor-title" className="tv-h2">
                  Instructor
                </h2>
                <div className="tv-panel mt-4 flex flex-wrap items-center justify-between gap-4">
                  <strong className="text-lg text-white">{course.instructorName}</strong>
                  {course.instructorPath ? (
                    <Link className="tv-btn-ghost" href={course.instructorPath}>
                      View instructor
                    </Link>
                  ) : null}
                </div>
              </section>
            ) : null}
            <section id="course-reviews" className="cdBlock" aria-labelledby="reviews-title">
              <h2 id="reviews-title" className="tv-h2">
                Reviews
              </h2>
              {reviews.length ? (
                <div className="cdReviews">
                  <p className="tv-mono text-sm text-white" aria-label="Course rating">
                    {average!.toFixed(1)} / 5 · {plural(reviews.length, "review")}
                  </p>
                  {reviews.map((review) => (
                    <article key={review.id} className="tv-panel">
                      <strong className="text-sm text-white">
                        {[review.author, review.rating + " / 5"].filter(Boolean).join(" · ")}
                      </strong>
                      <p className="cdText mt-2">{review.feedback}</p>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="tv-empty mt-4">No reviews yet.</p>
              )}
            </section>
            {course.faq?.length ? (
              <section id="course-faq" className="cdBlock" aria-labelledby="faq-title">
                <h2 id="faq-title" className="tv-h2">
                  FAQ
                </h2>
                <div className="cdFaq">
                  {course.faq.map((item, index) => (
                    <details key={index}>
                      <summary>{item.question}</summary>
                      <p>{item.answer}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
          <aside className="cdBuy border border-tv-line bg-tv-panel" aria-label="Course access">
            {introEndpoint && intro ? (
              <CourseVideo
                title={intro.title || course.title}
                endpoint={introEndpoint}
                viewEndpoint={introEndpoint + "/view"}
              />
            ) : (
              <CourseCover src={course.coverUrl} />
            )}
            <div className="grid gap-5 p-6">
              <AcademyCoursePaywall
                course={course}
                signedIn={Boolean(user)}
                hasAccess={Boolean(access)}
              />
              {firstLesson?.previewAvailable && !access ? (
                <Link className="tv-btn-ghost" href={previewHref(firstLesson.id)}>
                  Watch lesson 1 free
                </Link>
              ) : null}
              {includes.length ? (
                <div>
                  <p className="tv-eyebrow">This course includes</p>
                  <ul className="cdIncludes mt-3">
                    {includes.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </aside>
        </div>
      </div>
      <section className="tv-section border-t border-tv-line" aria-labelledby="more-title">
        <div className="tv-container">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="more-title" className="tv-h2">
              More courses in this channel
            </h2>
            <Link className="tv-btn-ghost" href={channelPath}>
              More in this channel
            </Link>
          </div>
          <div className="mt-6">
            <CourseGrid courses={related} empty="No other courses in this channel yet." />
          </div>
        </div>
      </section>
    </main>
  );
}
