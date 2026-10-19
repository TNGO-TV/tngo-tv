import { env } from "cloudflare:workers";
import { creatorOnboardingStep, creatorSignupMode } from "../../../lib/domain/creator-signup";
import { SiteHeader } from "../../site-header";
import { CreatorOnboarding } from "./creator-onboarding";
import "../creators.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Creators | TNGO TV", robots: { index: false, follow: false } };

export default async function CreatorOnboardingPage({ searchParams }: { searchParams: Promise<{ step?: string | string[] }> }) {
  const { step } = await searchParams;
  return <><SiteHeader /><main className="creatorOnboarding">
    <CreatorOnboarding
      mode={creatorSignupMode(env.CREATOR_SIGNUP_MODE)}
      initialStep={creatorOnboardingStep(step)}
    />
  </main></>;
}
