import { env } from "cloudflare:workers";
import { AccountFrame } from "./account-frame";
import { SignInFrame } from "./sign-in-frame";
import { SignUpFrame } from "./sign-up-frame";
import { AccessShell } from "../access-kit/access-shell";
import {
  customerConfiguration,
  type CustomerEnvironment,
} from "../../lib/server/customer-configuration";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import "./account.css";
type Props = {
  mode: "sign-in" | "sign-up" | "account";
  returnTo?: unknown;
  /** Account mode: the signed-in member the page has already confirmed. */
  member?: { name: string; email: string };
};
const INVITATION_RETURN = "/invite/accept";
export function AccountScreen({ mode, returnTo, member }: Props) {
  const config = customerConfiguration(env as CustomerEnvironment),
    destination = safeAccountReturnTo(returnTo);
  if (mode === "account" && member)
    return <AccountFrame enabled={config.enabled} member={member} />;
  const invited = destination === INVITATION_RETURN;
  if (mode === "sign-up")
    return (
      <AccessShell
        eyebrow={invited ? "You're invited" : undefined}
        title={
          invited ? (
            <>
              Your seat at <em>TNGO</em> is waiting.
            </>
          ) : (
            <>
              Films, courses and news <em>for shooters.</em>
            </>
          )
        }
        lead={
          invited
            ? "Someone at TNGO has invited you in. Create your account to accept it."
            : "Create your account to watch films, take courses and follow brands."
        }
      >
        <SignUpFrame returnTo={destination} enabled={config.enabled} />
      </AccessShell>
    );
  return (
    <AccessShell
      eyebrow={invited ? "You're invited" : "Members"}
      title={
        invited ? (
          <>
            Sign in to accept your <em>invitation.</em>
          </>
        ) : (
          <>
            Welcome back to <em>TNGO.</em>
          </>
        )
      }
      lead={
        invited
          ? "Already have a TNGO account? Sign in with the email address your invitation was sent to."
          : "Pick up where you left off: your films, courses and channels."
      }
    >
      <SignInFrame returnTo={destination} enabled={config.enabled} />
    </AccessShell>
  );
}
