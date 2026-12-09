import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getD1 } from "../../../db";
import { AccessShell } from "../../access-kit/access-shell";
import { invitationAccessStatus } from "../../../lib/server/invitations";
import { AcceptClient } from "./accept-client";
import { getCustomerUser } from "../../customer-auth";
import { customerSignInPath } from "../../../lib/auth/customer";
export const dynamic = "force-dynamic";
export const metadata = { title: "Accept your invitation | TNGO TV" };
export default async function Accept() {
  // Coming back here after accepting (a refresh, the back button) goes to the welcome page.
  const pending = /(?:^|;\s*)tngo_invite=[a-f0-9]{64}(?:;|$)/.test(
    (await headers()).get("cookie") ?? "",
  );
  // Accepting needs an account: a signed-out visitor with an invitation in hand makes one first;
  // anyone else signs in. Both come straight back here.
  if (!(await getCustomerUser()))
    redirect(
      pending ? "/sign-up?return_to=%2Finvite%2Faccept" : customerSignInPath("/invite/accept"),
    );
  if (!pending && (await invitationAccessStatus(getD1())).accepted) redirect("/welcome");
  return (
    <AccessShell
      eyebrow="You're invited"
      title={
        <>
          Almost there. <em>Welcome in.</em>
        </>
      }
      lead="Your account is ready. We're accepting your invitation and setting up your TNGO membership."
    >
      <AcceptClient />
    </AccessShell>
  );
}
