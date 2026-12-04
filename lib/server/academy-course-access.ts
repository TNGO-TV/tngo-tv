import { d1CourseAccess } from "./academy-d1";
/** Display summary; lesson routes separately authorize the stable account id. */
export async function getAcademyCourseAccess(
  courseId: string,
  accountUserId: string,
  email: string,
) {
  return accountUserId.trim() && email.trim() ? d1CourseAccess(courseId, accountUserId) : null;
}
