import type { ReactNode } from "react";
import Link from "../../visitor-navigation";
import type { PublishedAcademyCourse } from "../../../lib/server/academy-public";
import { formatCourseDuration, humanize } from "../academy-components";
import { formatCoursePrice } from "./media";

export function courseFacts(course: PublishedAcademyCourse) {
  return [
    course.level ? humanize(course.level) : "",
    course.lessonCount > 0
      ? `${course.lessonCount} lesson${course.lessonCount === 1 ? "" : "s"}`
      : "",
    formatCourseDuration(course.estimatedDurationMinutes),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function CourseCover({ src, alt = "" }: { src?: string | null; alt?: string }) {
  return src ? (
    <div className="aspect-video overflow-hidden bg-tv-ink">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        className="h-full w-full object-cover object-center"
      />
    </div>
  ) : (
    <div className="tv-neutral-box aspect-video" aria-hidden="true" />
  );
}

/** One published course: cover, channel, price, title, summary, instructor and facts. With
 * progress it becomes a My learning card that continues into the learner page. */
export function CourseCard({
  course,
  progress,
}: {
  course: PublishedAcademyCourse;
  progress?: number;
}) {
  const facts = courseFacts(course);
  const price = formatCoursePrice(course);
  const href = `/academy/courses/${encodeURIComponent(course.slug)}`;
  const completion =
    progress === undefined
      ? undefined
      : Math.max(0, Math.min(100, Math.round(Number.isFinite(progress) ? progress : 0)));
  const body = (
    <div>
      <CourseCover src={course.coverUrl} alt={course.title} />
      <div className="pt-5">
        <div className="flex items-center justify-between gap-2">
          <span className="tv-mono text-xs font-semibold uppercase tracking-wider text-tv-lime">
            {course.academyChannelName}
          </span>
          {price && completion === undefined ? (
            <span className="tv-mono text-xs font-bold text-white">{price}</span>
          ) : null}
        </div>
        <h3 className="mt-2 text-lg font-bold leading-snug text-white">{course.title}</h3>
        {course.shortDescription ? (
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-tv-muted">
            {course.shortDescription}
          </p>
        ) : null}
        {course.instructorName ? (
          <p className="mt-3 text-xs font-medium text-tv-muted">{course.instructorName}</p>
        ) : null}
      </div>
    </div>
  );
  if (completion !== undefined)
    return (
      <article className="group flex flex-col justify-between">
        <Link prefetch={false} href={href} className="hover:opacity-90">
          {body}
        </Link>
        <div className="grid gap-3 pt-4">
          <div className="flex items-center justify-between">
            <span className="tv-mono text-xs text-tv-muted">Progress</span>
            <span className="tv-mono text-xs font-semibold text-white">{completion}%</span>
          </div>
          <progress
            className="tv-meter"
            aria-label={`${course.title} progress`}
            max={100}
            value={completion}
          />
          <Link
            prefetch={false}
            className="tv-btn-lime"
            href={`/academy/learn/${encodeURIComponent(course.id)}`}
            aria-label={`Continue ${course.title}`}
          >
            Continue
          </Link>
        </div>
      </article>
    );
  return (
    <Link prefetch={false} href={href} className="group flex flex-col justify-between">
      {body}
      <div className="flex items-center justify-between gap-2 pt-3">
        <span className="tv-mono text-xs text-tv-muted">{facts || "Structured course"}</span>
        <span className="tv-mono text-xs font-semibold text-tv-lime">Open →</span>
      </div>
    </Link>
  );
}

/** A grid of course cards, or one plain line when there are none. */
export function CourseGrid({
  courses,
  empty,
  progress,
}: {
  courses: PublishedAcademyCourse[];
  empty: ReactNode;
  progress?: (course: PublishedAcademyCourse) => number;
}) {
  if (!courses.length) return <p className="tv-empty">{empty}</p>;
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
      {courses.map((course) => (
        <CourseCard key={course.id} course={course} progress={progress?.(course)} />
      ))}
    </div>
  );
}
