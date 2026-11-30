import { creatorStep } from "../../../lib/domain/creator-onboarding";
import { SiteHeader } from "../../site-header";
import { CreatorOnboarding } from "./creator-onboarding";
import { CreatorBottomNav } from "../creator-bottom-nav";
import "../../foundations-header.css";
import "../creators.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Creators | TNGO TV", robots: { index: false, follow: false } };

export default async function CreatorOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ step?: string | string[] }>;
}) {
  const { step } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main className="creatorOnboarding">
        <CreatorOnboarding initialStep={creatorStep(step)} />
      </main>
      <CreatorBottomNav />
    </>
  );
}
