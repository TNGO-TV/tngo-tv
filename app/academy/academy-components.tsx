import { academySubjects } from "../../lib/domain/academy-layout";
import { DiscoveryFilter } from "../discovery-filter";
import Link from "next/link";
import type {
  LearnerAcademyCourse,
  OpenAcademyOpportunity,
  PublishedAcademyCourse,
} from "../../lib/server/academy-public";

export function AcademySubnav() {
  return (
    <nav className="academySubnav" aria-label="Academy navigation">
      <Link href="/academy" className="academyHomeTab">Academy</Link>
      <div>
        {academySubjects.map(subject=><Link key={subject.slug} href={subject.slug === "firearms-101" ? "/academy/upcoming/firearms-101" : `/academy?subject=${subject.slug}`}>{subject.name}</Link>)}
      </div>
    </nav>
  );
}

export function CourseGrid({
  courses,
  emptyTitle,
  unavailable = false,
}: {
  courses: readonly PublishedAcademyCourse[];
  emptyTitle: string;
  emptyCopy?: string;
  unavailable?: boolean;
}) {
  if (unavailable) {
    return (
      <AcademyEmptyState title="The course catalogue is temporarily unavailable." />
    );
  }
  if (courses.length === 0) {
    return <AcademyEmptyState title={emptyTitle} />;
  }
  return <DiscoveryFilter label="Search courses" className="academyCourseGrid" items={courses.map(course => ({ key: course.id, text: `${course.title} ${course.shortDescription} ${course.academyChannelName} ${course.instructorName ?? ""}`, content: <CourseCard course={course} /> }))} />;
}

export function CourseCard({ course }: { course: PublishedAcademyCourse }) {
  const summary = course.shortDescription.trim() || course.description.trim();
  const facts = courseFacts(course);
  return (
    <article className="academyCourseCard">
      <Link className="academyCourseVisual" href={coursePath(course.slug)} aria-label={"View " + course.title}>
        {course.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={course.coverUrl} alt="" />
        ) : (
          <span className="academyCourseFallback" aria-hidden="true">
            <small>{course.academyChannelName}</small>
          </span>
        )}
        <span className="academyCourseAccess">{accessLabel(course)}</span>
      </Link>
      <div className="academyCourseBody">
        <p>{course.academyChannelName}</p>
        <h3>{course.title}</h3>
        {summary && <div className="academyCourseSummary">{summary}</div>}
        {facts.length > 0 && <div className="academyCourseFacts">{facts.map((fact) => <span key={fact}>{fact}</span>)}</div>}
        {course.instructorName && <small className="academyInstructor">Instructor · {course.instructorPath ? <Link href={course.instructorPath}>{course.instructorName}</Link> : course.instructorName}</small>}
        <Link className="academyTextLink" href={coursePath(course.slug)}>View course <b>→</b></Link>
      </div>
    </article>
  );
}

export function LearnerCourseGrid({ courses }: { courses: readonly LearnerAcademyCourse[] }) {
  return (
    <div className="academyLibraryGrid">
      {courses.map((course) => {
        const progress = clampProgress(course.progressPercent);
        return (
          <article className="academyLibraryCard" key={course.enrollmentId}>
            <div className="academyLibraryArt">
              {course.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={course.coverUrl} alt="" />
              ) : <span aria-hidden="true">{course.academyChannelName}</span>}
            </div>
            <div>
              <p>{course.academyChannelName}</p><h2>{course.title}</h2>
              <div className="academyProgressMeta"><span>{humanize(course.enrollmentStatus)}</span><b>{progress}%</b></div>
              <div className="academyProgressTrack" aria-label={progress + "% complete"}><i style={{ width: progress + "%" }} /></div>
              <Link href={learnerCoursePath(course.id)}>{progress > 0 ? "Continue course" : "Start course"} <b>→</b></Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function OpportunitySection({ opportunities }: { opportunities: readonly OpenAcademyOpportunity[] }) {
  if (opportunities.length === 0) return null;
  return (
    <section className="academyOpportunities" aria-labelledby="academy-opportunities-heading">
      <div className="academyOpportunityIntro">
        <h2 className="eyebrow red" id="academy-opportunities-heading">OPEN ACADEMY OPPORTUNITIES</h2>
      </div>
      <div className="academyOpportunityList">
        {opportunities.map((opportunity) => (
          <article key={opportunity.id}>
            <span>{humanize(opportunity.opportunityType)}</span><h3>{opportunity.title}</h3>
            {opportunity.description && <p>{opportunity.description}</p>}
          </article>
        ))}
        <Link href="/course-studio">Open Course Studio <b>↗</b></Link>
      </div>
    </section>
  );
}

export function AcademyEmptyState({ title, action }: {
  eyebrow?: string;
  title: string;
  copy?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div className="academyEmpty">
      <span className="academyEmptyMark" aria-hidden="true"><i /><i /><i /></span>
      <div><h3>{title}</h3></div>
      {action && <Link href={action.href}>{action.label} <b>→</b></Link>}
    </div>
  );
}

export function AcademyFooter() {
  return (
    <footer className="academyFooter">
      <Link href="/academy" aria-label="TNGO Academy home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/branding/tngo-white.png" alt="TNGO" /><span>ACADEMY</span>
      </Link>
      <span>© 2026 TNGO TV · 18+</span>
    </footer>
  );
}

export function humanize(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatCourseDuration(minutes: number | null) {
  if (minutes === null || !Number.isFinite(minutes) || minutes <= 0) return null;
  const rounded = Math.round(minutes);
  if (rounded < 60) return rounded + " min";
  const hours = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return remainder ? hours + " hr " + remainder + " min" : hours + " hr";
}

export function formatLessonDuration(milliseconds: number | null) {
  if (milliseconds === null || !Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  return formatCourseDuration(Math.max(1, Math.round(milliseconds / 60_000)));
}

export function accessLabel(course: Pick<PublishedAcademyCourse, "accessModel" | "priceMinor" | "currency">) {
  if (course.accessModel === "free") return "Open access";
  if (course.priceMinor !== null && course.priceMinor > 0 && course.currency) {
    try {
      return new Intl.NumberFormat("en", { style: "currency", currency: course.currency.toUpperCase() }).format(course.priceMinor / 100);
    } catch {
      // Fall through to the stored access model.
    }
  }
  return humanize(course.accessModel);
}

function courseFacts(course: PublishedAcademyCourse) {
  const facts: string[] = [];
  if (course.level.trim()) facts.push(humanize(course.level));
  if (course.lessonCount > 0) facts.push(course.lessonCount + " lesson" + (course.lessonCount === 1 ? "" : "s"));
  const duration = formatCourseDuration(course.estimatedDurationMinutes);
  if (duration) facts.push(duration);
  return facts;
}

function coursePath(slug: string) {
  return "/academy/courses/" + encodeURIComponent(slug);
}

function learnerCoursePath(courseId: string) {
  return "/academy/learn/" + encodeURIComponent(courseId);
}

function clampProgress(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}
