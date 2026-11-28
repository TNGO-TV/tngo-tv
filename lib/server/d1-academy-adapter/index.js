/** Publication-gated reader over the D1 course catalogue. */
export class AcademyAdapterError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
    this.name = "AcademyAdapterError";
  }
}
export function createAcademyAdapter({ nativeCourses }) {
  if (typeof window !== "undefined") throw new AcademyAdapterError("SERVER_ONLY");
  if (!nativeCourses?.listPublishedAcademyCourses || !nativeCourses?.getPublishedAcademyCourse)
    throw new AcademyAdapterError("CONFIGURATION_ERROR");
  const envelope = (course) => ({ course });
  return Object.freeze({
    async listPublishedCourses(input = {}) {
      if (
        Object.keys(input).some((k) => k !== "channelSlug") ||
        (input.channelSlug !== undefined && typeof input.channelSlug !== "string")
      )
        throw new AcademyAdapterError("INVALID_ARGUMENT");
      return (await nativeCourses.listPublishedAcademyCourses(input.channelSlug)).map(envelope);
    },
    async getPublishedCourse(input) {
      if (
        !input ||
        typeof input.value !== "string" ||
        !input.value.trim() ||
        !["slug", "id"].includes(input.lookup ?? "slug") ||
        Object.keys(input).some((k) => !["value", "lookup"].includes(k))
      )
        throw new AcademyAdapterError("INVALID_ARGUMENT");
      const course = await nativeCourses.getPublishedAcademyCourse(
        input.value,
        input.lookup ?? "slug",
      );
      return course ? envelope(course) : null;
    },
  });
}
