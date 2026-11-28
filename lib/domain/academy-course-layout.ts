export type AcademyAccess = "free" | "free-until" | "paid";
export type AcademyUnitKind = "lesson" | "quiz";

export type AcademyLayoutInput = {
  title: string;
  accessModel: "free" | "paid";
  paywallEnabled: boolean;
  modules: readonly { title: string; position: number }[];
  lessons: readonly {
    title: string;
    moduleTitle: string;
    position: number;
    previewAvailable: boolean;
    lessonType: "video" | "article" | "quiz";
  }[];
};

export function academyCourseLayout(input: AcademyLayoutInput) {
  const milestone =
    [...input.modules].sort((a, b) => a.position - b.position)[0]?.title ?? "Current milestone";
  const inMilestone = input.lessons
    .filter((lesson) => lesson.moduleTitle === milestone)
    .sort((a, b) => a.position - b.position);
  const freeEpisodes = inMilestone
    .filter((lesson) => lesson.previewAvailable)
    .map((lesson) => lesson.position);
  const freeUntil = freeEpisodes.length ? Math.max(...freeEpisodes) : 0;
  const access: AcademyAccess =
    input.accessModel === "free" && !input.paywallEnabled
      ? "free"
      : freeUntil > 0
        ? "free-until"
        : "paid";
  return {
    title: input.title,
    access,
    freeUntil: access === "free-until" ? freeUntil : undefined,
    milestone,
    rowSize: 3,
    units: inMilestone.map((lesson) => ({
      title: lesson.title,
      kind: lesson.lessonType === "quiz" ? ("quiz" as const) : ("lesson" as const),
      position: lesson.position,
    })),
    laterMilestones: input.modules.filter((module) => module.title !== milestone).length,
  };
}
