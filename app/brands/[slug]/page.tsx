import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NetworkFrame } from "../../tv/network-frame";

const brands = {
  "pof-usa": "POF USA",
  "hardy-rifles": "Hardy Rifles",
  "archon-firearms": "Archon Firearms",
  "grayboe-rifle-stocks": "Grayboe Rifle Stocks",
} as const;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const brand = brands[slug as keyof typeof brands];
  return brand ? { title: `${brand} | TNGO TV`, alternates: { canonical: `/brands/${slug}` } } : {};
}

export default async function BrandChannelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const brand = brands[slug as keyof typeof brands];
  if (!brand) notFound();
  const others = (Object.entries(brands) as [keyof typeof brands, string][])
    .filter(([key]) => key !== slug)
    .map(([key, name]) => [`/brands/${key}`, name] as const);
  return <NetworkFrame title={brand} line="Official channel." verified current={`/brands/${slug}`} lower={[["/", "Home"], ...others, ["/creators/example", "Creator"]]} />;
}
