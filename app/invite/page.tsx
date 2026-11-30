import { InvitationShell } from "./invite-shell";
import { InviteClient } from "./invite-client";
import "../foundations-header.css";
import "./invite.css";
export const metadata = { title: "Invitation | TNGO", referrer: "no-referrer" as const };
export default function Invitation() {
  return (
    <InvitationShell>
      <main className="invitationPage">
        <h1>Join TNGO</h1>
        <InviteClient />
      </main>
    </InvitationShell>
  );
}
