import { AccountPanel } from "./account-panel";
import { AccessCard } from "../access-kit/access-shell";

/** /sign-in: the account provider's sign-in (email first, then password, a code or two-step
 * sign-in as the account needs) inside TNGO's access card. */
export function SignInFrame({ returnTo, enabled }: { returnTo: string; enabled: boolean }) {
  return (
    <AccessCard heading="Sign in" intro={<p>Use the email address you joined with.</p>}>
      <div className="ax-authFrame signInFrameCard">
        {enabled ? (
          <AccountPanel mode="sign-in" returnTo={returnTo} />
        ) : (
          <p className="ax-alert" role="status">
            Account access is unavailable right now. Try again shortly.
          </p>
        )}
      </div>
    </AccessCard>
  );
}
