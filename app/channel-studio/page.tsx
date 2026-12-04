import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/channel-studio.json";
import StudioApp from "../brand-studio/studio-app";

export default function ChannelStudioPage() {
  return <StudioApp frames={layouts as unknown as RouteLayouts} />;
}
