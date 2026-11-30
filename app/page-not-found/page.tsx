import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import { bindDevices } from "../figma-layouts/bind";
import layouts from "../figma-layouts/data/page-not-found.json";

export const metadata: Metadata = {
  title: "Page not found | TNGO TV",
  robots: { index: false, follow: false },
};

/**
 * Page not found (frames 459:8964 family, FOR OWNER APPROVAL). The Worker renders this page,
 * with status 404, for any document request whose address is not in the route map.
 */
export default function PageNotFound() {
  const frames = layouts as unknown as RouteLayouts;
  const bindings = bindDevices(frames, (tree, set) => {
    const home = tree.descendants(tree.root).find((node) => node.name === "Go home");
    set(home, { href: "/", label: "Go home" });
  });
  return (
    <>
      <AgeGateBoundary />
      <FigmaLayoutView layouts={frames} bindings={bindings} />
    </>
  );
}
