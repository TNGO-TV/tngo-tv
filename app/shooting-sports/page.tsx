import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/shooting-sports.json";

export const metadata: Metadata = {
  alternates: { canonical: "/shooting-sports" },
  title: "Shooting Sports | TNGO TV",
  description: "Shooting Sports on TNGO TV.",
};

/** The approved Shooting sports frame (228:384 family). */
export default function ShootingSportsPage() {
  return (
    <>
      <AgeGateBoundary />
      <FigmaLayoutView layouts={layouts as unknown as RouteLayouts} />
    </>
  );
}
