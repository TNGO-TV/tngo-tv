export type CourseFilters = { level?: string; length?: string; price?: string };

/** Missing metadata never becomes a guessed level, duration or price. */
export function filterAcademyCourses<
  T extends { level: string; estimatedDurationMinutes: number | null; accessModel: string },
>(courses: readonly T[], filters: CourseFilters): T[] {
  return courses.filter((course) => {
    if (filters.level && course.level !== filters.level) return false;
    if (filters.price && course.accessModel !== filters.price) return false;
    if (filters.length) {
      const minutes = course.estimatedDurationMinutes;
      if (minutes === null || minutes <= 0) return false;
      if (filters.length === "short" && minutes >= 60) return false;
      if (filters.length === "medium" && (minutes < 60 || minutes > 180)) return false;
      if (filters.length === "long" && minutes <= 180) return false;
    }
    return true;
  });
}

/** Figma 03 Academy catalogue density (desktop Course cards row / grid). Empty slots keep the walkable layout. */
export const ACADEMY_HOME_PLACECARDS = 3;
export const ACADEMY_CHANNEL_PLACECARDS = 9;
