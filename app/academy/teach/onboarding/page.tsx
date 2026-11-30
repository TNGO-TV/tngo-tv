import type { Metadata } from "next";
import { getCustomerUser } from "../../../customer-auth";
import { TeachOnboarding } from "./teach-onboarding";

export const metadata: Metadata = { title: "Teach on TNGO | TNGO Academy" };

/** The first onboarding step: the member's account (frames 360:4064 family). */
export default async function TeachOnboardingStart() {
  const user = await getCustomerUser().catch(() => null);
  return (
    <TeachOnboarding
      step="account"
      account={user ? { name: user.displayName, email: user.email } : null}
    />
  );
}
