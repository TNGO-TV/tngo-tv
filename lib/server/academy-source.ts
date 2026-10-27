/** Current Academy screens read Odoo directly. Legacy D1 adapters are not fallback content. */
import { getOdooPublishedCourse, listOdooPublishedCourses } from "./odoo/catalogue";
import { odooLearnerLibrary } from "./odoo/learning";
export const listPublishedAcademyCourses = listOdooPublishedCourses;
export const getPublishedAcademyCourse = getOdooPublishedCourse;
export async function getLearnerAcademyLibrary(accountUserId: string, email: string) {
  return accountUserId.trim() && email.trim() ? odooLearnerLibrary(email) : [];
}
