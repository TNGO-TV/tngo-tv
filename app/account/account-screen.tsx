import {BetaShell} from '../beta/beta-shell';
import { env } from "cloudflare:workers";
import Link from "next/link";
import { SiteHeader } from "../site-header";
import { BetaSignUp } from "./beta-sign-up";
import "../beta/beta.css";
import { AccountPanel } from "./account-panel";
import { clerkConfiguration, type ClerkEnvironment } from "../../lib/server/clerk-configuration";
import { safeAccountReturnTo } from "../../lib/auth/customer";
import "./account.css";

type Props = { mode: "sign-in" | "sign-up" | "account"; returnTo?: unknown };
export function AccountScreen({ mode, returnTo }: Props) {
  const config = clerkConfiguration(env as ClerkEnvironment);
  const destination = safeAccountReturnTo(returnTo);
  if (mode === "sign-up") return <BetaShell><main className="betaPage"><h1>Sign up</h1>{config.enabled ? <BetaSignUp returnTo={destination}/> : <p role="status">Account access is unavailable.</p>}</main></BetaShell>;
  const isAccount = mode === "account";
  const title = mode === "sign-in" ? "Welcome back." : "My TNGO";
  return <><SiteHeader /><main className={`accountPage${isAccount ? " accountHub" : ""}`}>
    {isAccount && <aside className="accountSidebar"><p className="accountEyebrow">Client portal</p><nav aria-label="Your TNGO"><a href="/account" aria-current="page">My TNGO</a><a href="/academy/library">My learning</a><Link href="/account/templates">Pages &amp; templates</Link><Link href="/account/bookings">My bookings</Link><Link href="/account/billing">Billing</Link><Link href="/shop/orders">Merchandise orders</Link><Link href="/account/advertising">My advertising</Link><a href="#account-security-heading">Account &amp; devices</a></nav><p>Your films, learning and account.</p><Link href="/">Back to watch <span aria-hidden="true">→</span></Link></aside>}
    <div className="accountMain"><section className="accountIntro"><p className="accountEyebrow">{isAccount ? "Your personal workspace" : "Watch · Learn · Connect"}</p><h1>{title}</h1><p>{isAccount ? "Your learning, profile and the devices you use to watch." : "One account for your films, learning and community."}</p>{!isAccount && <a href="/academy">Explore the Academy <span aria-hidden="true">→</span></a>}</section>
    <section className="accountCard" aria-label="Account access">
      {config.enabled ? <AccountPanel mode={mode} returnTo={destination} /> : <div className="accountDetails"><h2>Account access is unavailable.</h2><p>Sign-in and registration are temporarily unavailable. Please try again later.</p><a className="accountSecondary" href="/academy">Explore the Academy</a></div>}
    </section>
    </div>
  </main></>;
}
