import { ChannelAccess } from "../brand-access/access-client";

export const metadata = { title: "Channel access | TNGO TV", referrer: "no-referrer" as const };
export default function ChannelInvitationAcceptancePage() {
  return <ChannelAccess returnTo="/channel-access" />;
}
