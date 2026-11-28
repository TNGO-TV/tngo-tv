import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/brand-access.json";
import { ChannelAccessFrame } from "./access-client";

export const metadata = { title: "Channel access | TNGO TV", referrer: "no-referrer" as const };
export default function BrandInvitationAcceptancePage() {
  return (
    <ChannelAccessFrame layouts={layouts as unknown as RouteLayouts} returnTo="/brand-access" />
  );
}
