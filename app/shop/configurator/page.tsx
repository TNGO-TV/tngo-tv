import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

// The rifle builder is withdrawn until the owner asks for it back: its address answers 404,
// and no page, menu or sitemap names it. RifleConfigurator and its parts stay in the code.
export const metadata: Metadata = {
  title: "Page not found | TNGO Store",
  robots: { index: false, follow: false },
};

export default function ShopConfiguratorPage() {
  notFound();
}
