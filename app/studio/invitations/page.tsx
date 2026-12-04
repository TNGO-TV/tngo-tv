import { InvitationAdmin } from "./invitation-admin";
import "../../invite/invite.css";
export const metadata = { title: "Invitations | TNGO Studio" };
export default function InvitationStudio() {
  return (
    <main className="invitationPage">
      <h1>Invitations</h1>
      <InvitationAdmin />
    </main>
  );
}
