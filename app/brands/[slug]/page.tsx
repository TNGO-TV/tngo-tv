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
  const brand = brands[(await params).slug as keyof typeof brands];
  return brand ? { title: `${brand} | TNGO TV` } : {};
}

export default async function BrandChannelPage({ params }: { params: Promise<{ slug: string }> }) {
  const brand = brands[(await params).slug as keyof typeof brands];
  if (!brand) notFound();
  return <NetworkFrame title={brand} line="Official channel. Nothing listed yet." verified />;
}
