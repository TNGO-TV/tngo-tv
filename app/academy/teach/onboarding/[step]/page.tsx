import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCustomerUser } from "../../../../customer-auth";
import { onboardingStep } from "../../../../../lib/domain/academy-instructor-application";
import { AcademyFooter } from "../../../academy-components";
import { TeachOnboarding } from "../teach-onboarding";
import "../../../academy-v2.css";

type Props = { params: Promise<{ step: string }> };

export const metadata: Metadata = { title: "Teach on TNGO | TNGO Academy" };

export default async function TeachOnboardingPage({ params }: Props) {
  const step = onboardingStep((await params).step);
  if (!step) notFound();
  const user = await getCustomerUser().catch(() => null);
  return (
    <main className="academyPage acTeach">
      <div className="acWrap">
        <h1 className="acHeading">Teach on TNGO</h1>
        <TeachOnboarding step={step.slug} account={user ? { name: user.displayName, email: user.email } : null} />
      </div>
      <AcademyFooter />
    </main>
  );
}
