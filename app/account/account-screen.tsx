import { env } from "cloudflare:workers";
import { AccountFrame } from "./account-frame";
import { SignInFrame } from "./sign-in-frame";
import { SignUpFrame } from "./sign-up-frame";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import "../invite/invite.css";
import "./account.css";
type Props = {
  mode: "sign-in" | "sign-up" | "account";
  returnTo?: unknown;
  /** Account mode: the signed-in member the page has already confirmed. */
  member?: { name: string; email: string };
};
export function AccountScreen({ mode, returnTo, member }: Props) {
  const config = clerkConfiguration(env as ClerkEnvironment),
    destination = safeAccountReturnTo(returnTo);
  // Sign in, Sign up and Account render their approved frames.
  if (mode === "sign-up") return <SignUpFrame returnTo={destination} enabled={config.enabled} />;
  if (mode === "account" && member)
    return <AccountFrame enabled={config.enabled} member={member} />;
  return <SignInFrame returnTo={destination} enabled={config.enabled} />;
}
