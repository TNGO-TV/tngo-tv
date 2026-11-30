import { InvitationShell } from "../invite-shell";
import { AcceptClient } from "./accept-client";
import "../../foundations-header.css";
import "../invite.css";
export const metadata = { title: "Join TNGO" };
export default function Accept() {
  return (
    <InvitationShell>
      <main className="invitationPage">
        <h1>Join TNGO</h1>
        <AcceptClient />
      </main>
    </InvitationShell>
  );
}
