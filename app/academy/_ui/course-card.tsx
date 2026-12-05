import Link from "next/link";
import "./tiles.css";
import type { PublishedAcademyCourse } from "../../../lib/server/academy-public";
import { formatCourseDuration, humanize } from "../academy-components";
import { Media, formatCoursePrice } from "./media";

/** Foundations Course card 127:268. Only source-backed values are rendered. */
export function CourseCard({
  course,
  progress,
}: {
  course: PublishedAcademyCourse;
  progress?: number;
}) {
  const href = `/academy/courses/${encodeURIComponent(course.slug)}`;
  const facts = [
    course.level && humanize(course.level),
    course.lessonCount > 0 && `${course.lessonCount} lessons`,
    formatCourseDuration(course.estimatedDurationMinutes),
  ].filter(Boolean);
  const price = formatCoursePrice(course);
  const completion =
    progress === undefined
      ? undefined
      : Math.max(0, Math.min(100, Math.round(Number.isFinite(progress) ? progress : 0)));
  return (
    <article className="acCourseCard">
      <Link href={href} className="acCourseLink">
        <Media src={course.coverUrl} />
        <h3 className="taTitle">{course.title}</h3>
      </Link>
      {course.instructorName && <span className="taMeta">{course.instructorName}</span>}
      {facts.length > 0 && <span className="taMeta">{facts.join(" · ")}</span>}
      {completion === undefined ? (
        price && <strong className="taPrice">{price}</strong>
      ) : (
        <>
          <span className="taMeta">{completion}%</span>
          <progress
            className="acProgress"
            aria-label={`${course.title} progress`}
            max={100}
            value={completion}
          />
          <Link className="taBtn" href={`/academy/learn/${encodeURIComponent(course.id)}`}>
            Continue
          </Link>
        </>
      )}
    </article>
  );
}
