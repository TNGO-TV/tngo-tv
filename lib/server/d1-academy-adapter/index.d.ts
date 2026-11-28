export interface NativePublishedCourseIdentity {
  id: string;
  slug: string;
}

export interface AcademyCourseEnvelope<Course> {
  /** Unmodified DTO returned by the native publication-gated reader. */
  course: Course;
}

export class AcademyAdapterError extends Error {
  readonly code: string;
  constructor(code: string);
}

export interface AcademyAdapter<Course, Detail> {
  listPublishedCourses(input?: { channelSlug?: string }): Promise<AcademyCourseEnvelope<Course>[]>;
  getPublishedCourse(input: {
    value: string;
    lookup?: "slug" | "id";
  }): Promise<AcademyCourseEnvelope<Detail> | null>;
}

/** Server-side trusted dependencies. Never bind readers from request input. */
export function createAcademyAdapter<
  Course extends NativePublishedCourseIdentity,
  Detail extends NativePublishedCourseIdentity,
>(options: {
  nativeCourses: {
    listPublishedAcademyCourses(channelSlug?: string): Promise<Course[]>;
    getPublishedAcademyCourse(value: string, lookup?: "slug" | "id"): Promise<Detail | null>;
  };
}): AcademyAdapter<Course, Detail>;
