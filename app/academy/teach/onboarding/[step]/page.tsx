import { logError } from "../../../../../lib/server/log";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCustomerUser } from "../../../../customer-auth";
import { onboardingStep } from "../../../../../lib/domain/academy-instructor-application";
import { TeachOnboarding } from "../teach-onboarding";

type Props = { params: Promise<{ step: string }> };

export const metadata: Metadata = { title: "Teach on TNGO | TNGO Academy" };

/** Profile, Channel, Payouts and Review (frames 360:4221 family). The account step lives at
 * /academy/teach/onboarding. */
export default async function TeachOnboardingPage({ params }: Props) {
  const step = onboardingStep((await params).step);
  if (!step) notFound();
  if (step.slug === "account") redirect("/academy/teach/onboarding");
  const user = await getCustomerUser().catch((error) => {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("academy.onboarding.identity", error);
    return null;
  });
  return (
    <TeachOnboarding
      step={step.slug}
      account={user ? { name: user.displayName, email: user.email } : null}
    />
  );
}
