import { createAcademyAdapter } from "./d1-academy-adapter/index.js";
import { listD1PublishedCourses, getD1PublishedCourse, d1LearnerLibrary } from "./academy-d1";
const adapter = () =>
  createAcademyAdapter({
    nativeCourses: {
      listPublishedAcademyCourses: listD1PublishedCourses,
      getPublishedAcademyCourse: getD1PublishedCourse,
    },
  });
export async function listPublishedAcademyCourses(channelSlug?: string) {
  return (await adapter().listPublishedCourses(channelSlug ? { channelSlug } : {})).map(
    (row) => row.course,
  );
}
export async function getPublishedAcademyCourse(value: string, lookup: "slug" | "id" = "slug") {
  return (await adapter().getPublishedCourse({ value, lookup }))?.course ?? null;
}
export async function getLearnerAcademyLibrary(accountUserId: string, _email: string) {
  return accountUserId.trim() ? d1LearnerLibrary(accountUserId) : [];
}
