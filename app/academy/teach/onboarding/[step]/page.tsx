import { logError } from "../../../../../lib/server/log";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCustomerUser } from "../../../../customer-auth";
import { onboardingStep } from "../../../../../lib/domain/academy-instructor-application";
import { TeachOnboarding } from "../teach-onboarding";

type Props = { params: Promise<{ step: string }> };

export const metadata: Metadata = { title: "Teach on TNGO | TNGO Academy" };

export default async function TeachOnboardingPage({ params }: Props) {
  const step = onboardingStep((await params).step);
  if (!step) notFound();
  const user = await getCustomerUser().catch((error) => {
    if (!(error instanceof Error && (error.name === "AbortError" || error.name === "SyntaxError")))
      logError("academy.onboarding.identity", error);
    return null;
  });
  return (
    <main className="taPage" data-academy="onboarding">
      <h1>Teach on TNGO</h1>
      <TeachOnboarding
        step={step.slug}
        account={user ? { name: user.displayName, email: user.email } : null}
      />
    </main>
  );
}
