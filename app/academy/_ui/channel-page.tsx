import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { academyChannelBySlug, academyChannelPath } from "../../../lib/domain/academy-layout";
import { filterAcademyCourses, type CourseFilters } from "../../../lib/domain/academy-catalogue";
import { listPublishedAcademyCourses } from "../../../lib/server/academy-source";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { academyChannelBindings } from "../academy-exact-bindings";
import advancedSkills from "../../figma-layouts/data/academy--advanced-skills.json";
import firearms101 from "../../figma-layouts/data/academy--firearms-101.json";
import gunsmith from "../../figma-layouts/data/academy--gunsmith.json";
import skillsAndTraining from "../../figma-layouts/data/academy--skills-and-training.json";
import sportShooting from "../../figma-layouts/data/academy--sport-shooting.json";

const frames: Record<string, unknown> = {
  "advanced-skills": advancedSkills,
  "firearms-101": firearms101,
  gunsmith,
  "skills-and-training": skillsAndTraining,
  "sport-shooting": sportShooting,
};
type Search = Promise<Record<string, string | string[] | undefined>>;

export function academyChannelMetadata(slug: string): Metadata {
  const channel = academyChannelBySlug(slug);
  return channel
    ? {
        title: `${channel.name} | TNGO Academy`,
        alternates: { canonical: academyChannelPath(channel.slug) },
      }
    : {};
}
export async function AcademyChannelPage({
  slug,
  searchParams,
}: {
  slug: string;
  searchParams?: Search;
}) {
  const channel = academyChannelBySlug(slug);
  if (!channel) notFound();
  const layouts = frames[channel.slug] as RouteLayouts | undefined;
  if (!layouts) notFound();
  const query = (await searchParams) ?? {};
  const pick = (key: keyof CourseFilters) => {
    const value = query[key];
    return typeof value === "string" && value ? value : undefined;
  };
  const filters: CourseFilters = {
    level: pick("level"),
    length: pick("length"),
    price: pick("price"),
  };
  const all = await listPublishedAcademyCourses(channel.slug);
  const levels = [...new Set(all.map((course) => course.level).filter(Boolean))].sort();
  return (
    <FigmaLayoutView
      layouts={layouts}
      bindings={academyChannelBindings(
        layouts,
        filterAcademyCourses(all, filters),
        filters,
        levels,
      )}
    />
  );
}
