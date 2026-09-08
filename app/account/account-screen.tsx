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
    <section className="accountIntro"><p className="eyebrow red">TNGO TV</p><h1>{title}</h1><p>One account for your TNGO Academy courses and learning progress.</p><a href="/academy">Explore the Academy →</a></section>
    <section className="accountCard" aria-label={mode === "sign-up" ? "Registration" : "Account access"}>
      {config.enabled ? <AccountPanel publishableKey={config.publishableKey} mode={mode} returnTo={destination} /> : <div className="accountDetails"><h2>Registration is opening soon.</h2><p>Existing members can continue with their current sign-in.</p></div>}
      {!config.enabled && <div className="accountExisting"><p>Previously used ChatGPT to join TNGO?</p><a href={`/signin-with-chatgpt?return_to=${encodeURIComponent(destination === "/account" ? "/academy/library" : destination)}`}>Continue with your existing account →</a><small>New accounts have a separate course library. Purchases are not transferred automatically.</small></div>}
    </section>
  </main></>;
}
