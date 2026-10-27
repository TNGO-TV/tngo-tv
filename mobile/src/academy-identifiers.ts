/** Concrete identities from legacy reads and THREAD 3's D1 studio. Not authorization. */
export const uuidSource = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}';
export const courseIdSource = String.raw`(?:odoo_[1-9]\d*|course_${uuidSource})`;
export const lessonIdSource = String.raw`(?:odoo_slide_[1-9]\d*|lesson_${uuidSource})`;
const d1 = (prefix: string, value: unknown) => typeof value === 'string' && new RegExp(`^${prefix}_${uuidSource}$`).test(value);
const legacy = (prefix: string, value: unknown, zero = false) => {
  if (typeof value !== 'string') return false;
  const match = new RegExp(`^${prefix}_(${zero ? '\\d+' : '[1-9]\\d*'})$`).exec(value);
  return !!match && Number.isSafeInteger(Number(match[1]));
};
export const isCourseId = (value: unknown): value is string => legacy('odoo', value) || d1('course', value);
export const isLessonId = (value: unknown): value is string => legacy('odoo_slide', value) || d1('lesson', value);
export const isEnrollmentId = (value: unknown): value is string => legacy('odoo_enroll', value) || d1('enrol', value);
export const isSectionId = (value: unknown, course: string): value is string => legacy('odoo_section', value, true) || d1('section', value) || (course.startsWith('course_') && value === `outline_${course}`);
export const isLessonPair = (course: unknown, lesson: unknown) => isCourseId(course) && isLessonId(lesson) && course.startsWith('odoo_') === lesson.startsWith('odoo_slide_');
export function isResourceId(value: unknown): value is string | number {
  return typeof value === 'number' ? Number.isSafeInteger(value) && value > 0 : typeof value === 'string' && (/^[1-9]\d*$/.test(value) ? Number.isSafeInteger(Number(value)) : /^[A-Za-z][A-Za-z0-9_-]{0,199}$/.test(value));
}
