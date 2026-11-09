import policies from "./policies.json";
import { FigmaLayoutView, type RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/legal.json";
import { legalIndexBindings } from "./legal-exact-bindings";
export const metadata = { title: "Policies | TNGO TV" };
export default function LegalIndex() {
  const frames = layouts as unknown as RouteLayouts;
  return <FigmaLayoutView layouts={frames} bindings={legalIndexBindings(frames, policies)} />;
}
