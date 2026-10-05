import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ChannelPageShell from "../../../tv/channel-page-shell";

export const dynamic = "force-dynamic";

const BRAND_CHANNELS = [
  { slug: "pof-usa", name: "POF USA" },
  { slug: "hardy-rifles", name: "Hardy Rifles" },
  { slug: "archon-firearms", name: "Archon Firearms" },
  { slug: "grayboe-rifle-stocks", name: "Grayboe Rifle Stocks" },
] as const;

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const brand = BRAND_CHANNELS.find((item) => item.slug === slug);
  if (!brand) return {};
  return {
    title: `${brand.name} | TNGO TV`,
    alternates: { canonical: `/brands/${brand.slug}` },
  };
}

export default async function BrandChannelPage({ params }: PageProps) {
  const { slug } = await params;
  const brand = BRAND_CHANNELS.find((item) => item.slug === slug);
  if (!brand) notFound();
  return (
    <ChannelPageShell
      kind="brand"
      name={brand.name}
      description=""
      assets={[]}
    />
  );
}
