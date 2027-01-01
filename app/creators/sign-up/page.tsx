import { env } from "cloudflare:workers";
import { AccountPanel } from "../../account/account-panel";
import { CREATOR_ONBOARDING_PATH } from "../../../lib/domain/creator-signup";
import {
  customerConfiguration,
  type CustomerEnvironment,
} from "../../../lib/server/customer-configuration";
import "../creators.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Creators | TNGO TV",
  alternates: { canonical: "/creators/sign-up" },
};

/** Trigger account creation only, then creator onboarding. */
export default function CreatorSignUpPage() {
  const enabled = customerConfiguration(env as CustomerEnvironment).enabled;
  return (
    <>
      <main className="creatorOnboarding creatorSignUp">
        <section className="creatorOnboardingCard" aria-labelledby="creator-sign-up-title">
          <h1 id="creator-sign-up-title">Get started</h1>
          {enabled ? <AccountPanel mode="sign-up" returnTo={CREATOR_ONBOARDING_PATH} /> : null}
        </section>
      </main>
    </>
  );
}
