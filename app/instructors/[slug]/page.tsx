import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedInstructorProfile } from "../../../lib/server/instructor-public-profiles";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/instructors--_slug.json";
import { instructorBindings } from "./instructor-exact-bindings";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await getPublishedInstructorProfile((await params).slug);
  return profile
    ? {
        title: `${profile.displayName} | Instructor | TNGO Academy`,
        alternates: { canonical: profile.profilePath },
      }
    : {};
}
export default async function InstructorPage({ params }: Props) {
  const profile = await getPublishedInstructorProfile((await params).slug);
  if (!profile) notFound();
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={instructorBindings(frames, profile)} />;
}
