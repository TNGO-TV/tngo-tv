import { creatorStep } from "../../../lib/domain/creator-onboarding";
import { CreatorOnboarding } from "./creator-onboarding";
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
      <main className="creatorOnboarding">
        <CreatorOnboarding initialStep={creatorStep(step)} />
      </main>
    </>
  );
}
