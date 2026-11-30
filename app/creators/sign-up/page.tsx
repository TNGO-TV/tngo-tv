import { env } from "cloudflare:workers";
import { AccountPanel } from "../../account/account-panel";
import { SiteHeader } from "../../site-header";
import { CreatorBottomNav } from "../creator-bottom-nav";
import { CREATOR_ONBOARDING_PATH } from "../../../lib/domain/creator-signup";
import { clerkConfiguration, type ClerkEnvironment } from "../../../lib/server/clerk-configuration";
import "../../foundations-header.css";
import "../creators.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Creators | TNGO TV",
  alternates: { canonical: "/creators/sign-up" },
};

/** Clerk account creation only, then creator onboarding. */
export default function CreatorSignUpPage() {
  const enabled = clerkConfiguration(env as ClerkEnvironment).enabled;
  return (
    <>
      <SiteHeader />
      <main className="creatorOnboarding creatorSignUp">
        <section className="creatorOnboardingCard" aria-labelledby="creator-sign-up-title">
          <h1 id="creator-sign-up-title">Get started</h1>
          {enabled ? <AccountPanel mode="sign-up" returnTo={CREATOR_ONBOARDING_PATH} /> : null}
        </section>
      </main>
      <CreatorBottomNav />
    </>
  );
}
