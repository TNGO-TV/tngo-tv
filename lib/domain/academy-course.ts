export const ACADEMY_ROW_SIZE = 3;

export const ACADEMY_ACCESS = ["free", "free_until", "paywalled"] as const;
export type AcademyAccess = (typeof ACADEMY_ACCESS)[number];

export const ACADEMY_UNIT_KINDS = ["lesson", "quiz"] as const;
export type AcademyUnitKind = (typeof ACADEMY_UNIT_KINDS)[number];

export type AcademyUnit = {
  id: string;
  title: string;
  kind: AcademyUnitKind;
  index: number;
};

export type AcademyMilestone = {
  id: string;
  title: string;
  units: readonly AcademyUnit[];
};

export type AcademyCourse = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  access: AcademyAccess;
  freeUntilEpisode: number | null;
  milestones: readonly AcademyMilestone[];
};

export function academyVisibleUnits(
  course: AcademyCourse,
  completedMilestoneIds: readonly string[],
) {
  const open = course.milestones.filter(
    (item, index) => index === 0 || completedMilestoneIds.includes(course.milestones[index - 1].id),
  );
  return open.flatMap((item) => item.units);
}

export function academyUnitAccess(course: AcademyCourse, unit: AcademyUnit): AcademyAccess {
  if (course.access === "free") return "free";
  if (
    course.access === "free_until" &&
    course.freeUntilEpisode !== null &&
    unit.index <= course.freeUntilEpisode
  )
    return "free";
  return "paywalled";
}

export function academyRows(units: readonly AcademyUnit[]) {
  const rows: AcademyUnit[][] = [];
  for (let index = 0; index < units.length; index += ACADEMY_ROW_SIZE)
    rows.push(units.slice(index, index + ACADEMY_ROW_SIZE));
  return rows;
}
