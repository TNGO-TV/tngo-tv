import { parseOdooCourseId } from "./odoo/mappers";
import { odooCourseAccess } from "./odoo/learning";
import { getD1 } from "../../db";
import { academyEnrollmentAccessPredicate } from "./academy-access";

/** Display-only access summary. Lesson, playback and progress routes still authorize every request. */
export async function getAcademyCourseAccess(courseId: string, accountUserId: string, email: string) {
  if (!accountUserId.trim() || !email.trim()) return null;
  if (courseId.startsWith("odoo_") && parseOdooCourseId(courseId) !== null) return odooCourseAccess(courseId, email);
  return getD1().prepare(`
    SELECT enrollment.id AS enrollmentId, enrollment.status
    FROM academy_enrollments enrollment
    JOIN academy_courses course
      ON course.programme_id = enrollment.course_id
     AND course.organization_id = enrollment.organization_id
    JOIN programmes programme
      ON programme.id = course.programme_id
     AND programme.organization_id = course.organization_id
    JOIN channels instructor
      ON instructor.id = course.instructor_channel_id
     AND instructor.organization_id = course.organization_id
    JOIN academy_instructor_profiles profile
      ON profile.channel_id = instructor.id
     AND profile.organization_id = instructor.organization_id
    WHERE enrollment.organization_id = 'org_tngo'
      AND enrollment.course_id = ?
      AND enrollment.account_user_id = ?
      AND enrollment.user_email = ?
      AND enrollment.status IN ('active', 'completed')
      AND course.status = 'published'
      AND course.published_at IS NOT NULL
      AND course.automatic_publish = 0
      AND course.automatic_syndication = 0
      AND programme.status = 'published'
      AND programme.rights_confirmed = 1
      AND instructor.channel_type = 'instructor'
      AND instructor.verification_status = 'verified'
      AND instructor.publishing_status = 'active'
      AND profile.verification_status = 'verified'
      AND profile.status = 'active'
      AND ${academyEnrollmentAccessPredicate}
    LIMIT 1
  `).bind(courseId, accountUserId, email.trim().toLowerCase())
    .first<{ enrollmentId: string; status: "active" | "completed" }>();
}
