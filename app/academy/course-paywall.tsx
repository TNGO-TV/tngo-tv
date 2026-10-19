import type { PublishedAcademyCourse } from "../../lib/server/academy-public";
import { customerSignInPath } from "../../lib/auth/customer";
import { formatCoursePrice } from "./_ui/media";
import { AcademyEnrollmentAction } from "./enrollment-action";

/** Price and the join / checkout action for one course. */
export function AcademyCoursePaywall({ course, signedIn, hasAccess = false }: {
  course: PublishedAcademyCourse;
  signedIn: boolean;
  hasAccess?: boolean;
}) {
  const price = formatCoursePrice(course);
  return (
    <div className="taBuy" id="course-access">
      {price && !hasAccess && <strong className="taPrice">{price}</strong>}
      <AcademyEnrollmentAction
        accessModel={course.accessModel}
        courseId={course.id}
        signedIn={signedIn}
        hasAccess={hasAccess}
        testCheckoutAvailable={course.testCheckoutAvailable}
        signInHref={customerSignInPath(`/academy/courses/${encodeURIComponent(course.slug)}#course-access`)}
      />
    </div>
  );
}
