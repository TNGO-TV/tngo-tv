import { AccessShell } from "../access-kit/access-shell";
import { InviteClient } from "./invite-client";
export const metadata = { title: "Your invitation | TNGO", referrer: "no-referrer" as const };
export default function Invitation() {
  return (
    <AccessShell
      eyebrow="You're invited"
      title={
        <>
          Your seat at <em>TNGO</em> is waiting.
        </>
      }
      lead="TNGO TV is independent firearms media: films, live broadcasts, Academy courses and verified brand channels, for a membership of real, verified shooters."
      barAction={{ href: "/sign-in?return_to=%2Finvite%2Faccept", label: "Sign in" }}
    >
      <InviteClient />
    </AccessShell>
  );
}
