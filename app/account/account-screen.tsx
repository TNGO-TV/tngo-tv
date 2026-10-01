import { env } from "cloudflare:workers";
import { SiteHeader } from "../site-header";
import { AccountPanel } from "./account-panel";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import "./account.css";

type Props = { mode: "sign-in" | "sign-up" | "account"; returnTo?: unknown };
export function AccountScreen({ mode, returnTo }: Props) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  const destination = safeAccountReturnTo(returnTo);
  const title = mode === "sign-up" ? "Create your account." : mode === "sign-in" ? "Welcome back." : "Your account.";
  return <><SiteHeader /><main className="accountPage">
    <section className="accountIntro"><p className="eyebrow red">TNGO TV</p><h1>{title}</h1><p>Your TNGO account, content and approved workspaces.</p><a href="/academy">Explore the Academy →</a>{mode === "account" && <p><a href="/account/community">Your community profile →</a></p>}</section>
    <section className="accountCard" aria-label={mode === "sign-up" ? "Registration" : "Account access"}>
      {config.enabled ? <AccountPanel mode={mode} returnTo={destination} /> : <div className="accountDetails"><h2>Registration is opening soon.</h2><p>Please check back shortly.</p></div>}
    </section>
  </main></>;
}
