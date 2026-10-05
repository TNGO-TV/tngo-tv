export type AcademyAccess = "free" | "free-until" | "paid";
export type AcademyUnitKind = "lesson" | "quiz";

export type AcademyLayoutInput = {
  title: string;
  accessModel: "free" | "paid";
  paywallEnabled: boolean;
  modules: readonly { title: string; position: number }[];
  lessons: readonly { title: string; moduleTitle: string; position: number; previewAvailable: boolean; lessonType: "video" | "article" | "quiz" }[];
};

export function academyCourseLayout(input: AcademyLayoutInput) {
  const milestone = [...input.modules].sort((a, b) => a.position - b.position)[0]?.title ?? "Current milestone";
  const inMilestone = input.lessons.filter((lesson) => lesson.moduleTitle === milestone).sort((a, b) => a.position - b.position);
  const freeCount = inMilestone.filter((lesson) => lesson.previewAvailable).length;
  const access: AcademyAccess = input.accessModel === "free" && !input.paywallEnabled ? "free" : freeCount > 0 ? "free-until" : "paid";
  return {
    title: input.title,
    access,
    freeUntil: access === "free-until" ? freeCount : undefined,
    milestone,
    units: inMilestone.slice(0, 3).map((lesson) => ({ title: lesson.title, kind: lesson.lessonType === "quiz" ? "quiz" as const : "lesson" as const })),
    hiddenCount: Math.max(0, inMilestone.length - 3),
  };
}
