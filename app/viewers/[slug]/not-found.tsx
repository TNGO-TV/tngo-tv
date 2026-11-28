import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import { bindDevices } from "../../figma-layouts/bind";
import { bindFooter } from "../../figma-layouts/footer";
import layouts from "../../figma-layouts/data/viewers--_slug.json";

/** The approved /viewers/[slug] frame: personal profiles are account-private. */
export default function PrivateProfileNotFound() {
  const frames = layouts as unknown as RouteLayouts;
  return (
    <FigmaLayoutView
      layouts={frames}
      bindings={bindDevices(frames, (tree, set) => bindFooter(tree, set))}
    />
  );
}
