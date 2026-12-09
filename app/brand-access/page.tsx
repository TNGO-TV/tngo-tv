import { ChannelAccess } from "./access-client";

export const metadata = { title: "Channel access | TNGO TV", referrer: "no-referrer" as const };
export default function BrandInvitationAcceptancePage() {
  return <ChannelAccess returnTo="/brand-access" />;
}
