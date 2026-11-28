import type { Metadata } from "next";
import { listPublishedAcademyCourses } from "../../lib/server/academy-source";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/academy.json";
import { academyHomeBindings } from "./academy-exact-bindings";

import "./catalogue-frame.css";

export const metadata: Metadata = {
  title: "Academy | TNGO TV",
  alternates: { canonical: "/academy" },
};
export default async function AcademyHomePage() {
  const courses = await listPublishedAcademyCourses();
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={academyHomeBindings(frames, courses)} />;
}
