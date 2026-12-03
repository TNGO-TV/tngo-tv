import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brand-studio.json";
import StudioApp from "./studio-app";

export default function BrandStudioPage() {
  return <StudioApp frames={layouts as unknown as RouteLayouts} />;
}
