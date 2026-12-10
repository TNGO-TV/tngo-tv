import type { Metadata } from "next";
import { BrandPacksClient } from "./brand-packs-client";

export const metadata: Metadata = {
  title: "Brand Onboarding Packs | TNGO Studio",
  robots: { index: false, follow: false },
};

export default function StudioBrandPacksPage() {
  return <BrandPacksClient />;
}
