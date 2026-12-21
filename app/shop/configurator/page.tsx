import type { Metadata } from "next";
import { safeJsonLd } from "../../../lib/domain/safe-json-ld";
import { SHOP_ORIGIN } from "../../../lib/domain/shop-seo";
import { decodeBuildCode } from "../../../lib/domain/rifle-configurator";
import { ShopShell } from "../shop-shell";
import { RifleConfigurator } from "./rifle-configurator";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rifle builder | TNGO Store",
  description:
    "Plan a rifle: pick the platform, barrel, optic, trigger and finish, and see the estimated weight, length and price.",
  alternates: { canonical: `${SHOP_ORIGIN}/shop/configurator` },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    siteName: "TNGO Store",
    url: `${SHOP_ORIGIN}/shop/configurator`,
    title: "TNGO rifle builder",
    description: "Plan a rifle and share the build.",
  },
};

export default async function ShopConfiguratorPage({
  searchParams,
}: {
  searchParams?: Promise<{ build?: string | string[] }>;
}) {
  const resolved = (await searchParams) ?? {};
  const rawBuild = Array.isArray(resolved.build) ? resolved.build[0] : resolved.build;
  const initialConfig = decodeBuildCode(rawBuild);

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "TNGO Store", item: `${SHOP_ORIGIN}/shop` },
          {
            "@type": "ListItem",
            position: 2,
            name: "Rifle Configurator",
            item: `${SHOP_ORIGIN}/shop/configurator`,
          },
        ],
      },
      {
        "@type": "WebApplication",
        name: "TNGO Rifle Configurator",
        url: `${SHOP_ORIGIN}/shop/configurator`,
        applicationCategory: "ShoppingApplication",
        operatingSystem: "Any",
      },
    ],
  };

  return (
    <ShopShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <RifleConfigurator initialConfig={initialConfig} />
    </ShopShell>
  );
}
