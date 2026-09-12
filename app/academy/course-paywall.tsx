import Link from "next/link";
import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import { customerSignInPath } from "../../lib/auth/customer";
import { accessLabel, formatCourseDuration } from "./academy-components";
import { AcademyEnrollmentAction } from "./enrollment-action";

export function AcademyCoursePaywall({ course, signedIn, hasAccess = false }: {
  course: PublishedAcademyCourse;
  signedIn: boolean;
  hasAccess?: boolean;
}) {
  return <section className="academyPaywall" id="course-access" aria-labelledby="course-access-title">
    <p className="eyebrow red">{hasAccess ? "YOUR CLASS" : "CLASS ACCESS"}</p>
    <h2 id="course-access-title">{hasAccess ? "Your class is unlocked." : course.accessModel === "free" ? "Join this class." : "Unlock this class."}</h2>
    <div className="academyPaywallPrice"><strong>{accessLabel(course)}</strong><span>{course.accessModel === "paid" ? "One-time class purchase" : "Free enrollment"}</span></div>
    <p>{hasAccess ? "Continue learning with your saved lesson progress." : "Get the full published class and keep your lesson progress in your Academy library."}</p>
    <ul>
      <li>{course.lessonCount} published {course.lessonCount === 1 ? "lesson" : "lessons"}{formatCourseDuration(course.estimatedDurationMinutes) ? ` · ${formatCourseDuration(course.estimatedDurationMinutes)}` : ""}</li>
      <li>Access linked to your signed-in account</li>
      {course.accessModel === "paid" && <li>No recurring subscription</li>}
    </ul>
    <AcademyEnrollmentAction
      accessModel={course.accessModel}
      courseId={course.id}
      signedIn={signedIn}
      hasAccess={hasAccess}
      testCheckoutAvailable={course.testCheckoutAvailable}
      signInHref={customerSignInPath(`/academy/courses/${encodeURIComponent(course.slug)}#course-access`)}
    />
    <Link className="academyPaywallDetails" href={`/academy/courses/${encodeURIComponent(course.slug)}`}>View class details and outline →</Link>
  </section>;
}
