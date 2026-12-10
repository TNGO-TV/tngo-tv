import type { Metadata } from "next";
import { BrandOnboardingForm } from "./brand-onboarding-form";

export const metadata: Metadata = {
  title: "Brand Launch Pack | TNGO TV",
  description:
    "Submit your brand artwork, story, social links, flagship film, and top 4 featured products to launch your official TNGO Brand Page.",
  robots: { index: false, follow: false },
};

export default function BrandOnboardingPage() {
  return <BrandOnboardingForm />;
}
