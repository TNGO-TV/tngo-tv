export type AcademyAccess = "free" | "free-until" | "paid";
export type AcademyUnitKind = "lesson" | "quiz";
export const ACADEMY_ROW_SIZE = 3;

export type AcademyLayoutInput = {
  title: string;
  accessModel: "free" | "paid";
  paywallEnabled: boolean;
  modules: readonly { title: string; position: number }[];
  lessons: readonly { title: string; moduleTitle: string; position: number; previewAvailable: boolean; lessonType: "video" | "article" | "quiz" }[];
};

export function academyCourseLayout(input: AcademyLayoutInput) {
  const modules = [...input.modules].sort((a, b) => a.position - b.position);
  const milestone = modules[0]?.title ?? "Current milestone";
  const inMilestone = input.lessons.filter((lesson) => lesson.moduleTitle === milestone).sort((a, b) => a.position - b.position);
  const freeCount = inMilestone.filter((lesson) => lesson.previewAvailable).length;
  const access: AcademyAccess = input.accessModel === "free" && !input.paywallEnabled ? "free" : freeCount > 0 ? "free-until" : "paid";
  const units = inMilestone.map((lesson) => ({ title: lesson.title, kind: lesson.lessonType === "quiz" ? "quiz" as const : "lesson" as const }));
  const rows: typeof units[] = [];
  for (let index = 0; index < units.length; index += ACADEMY_ROW_SIZE) rows.push(units.slice(index, index + ACADEMY_ROW_SIZE));
  return {
    title: input.title,
    access,
    freeUntil: access === "free-until" ? freeCount : undefined,
    milestone,
    rows,
    hiddenMilestoneCount: Math.max(0, modules.length - 1),
  };
}
