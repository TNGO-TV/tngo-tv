export { listD1PublishedCourses as listPublishedAcademyCourses, getD1PublishedCourse as getPublishedAcademyCourse } from './academy-d1';
import { d1LearnerLibrary } from './academy-d1';
export async function getLearnerAcademyLibrary(accountUserId: string, email: string) {
 return accountUserId.trim() && email.trim() ? d1LearnerLibrary(accountUserId) : [];
}
