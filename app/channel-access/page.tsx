import type { RouteLayouts } from "../figma-layouts/figma-layout-view";
import layouts from "../figma-layouts/data/channel-access.json";
import { ChannelAccessFrame } from "../brand-access/access-client";

export const metadata = { title: "Channel access | TNGO TV", referrer: "no-referrer" as const };
export default function ChannelInvitationAcceptancePage() {
  return (
    <ChannelAccessFrame layouts={layouts as unknown as RouteLayouts} returnTo="/channel-access" />
  );
}
