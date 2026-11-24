import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import layouts from "../../figma-layouts/data/viewers--_slug.json";

export const dynamic = "force-dynamic";
export const metadata = { title: "Private profile | TNGO TV", robots: { index: false, follow: false } };

/** Personal profiles are account-private; saving one never allocates a public slug. Every
 * /viewers address shows the approved private-profile frame. */
export default function ViewerPage() {
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={bindDevices(frames, (tree, set) => bindFooter(tree, set))} />;
}
