import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "./brand-screen.css";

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
  const slug = (await params).slug as keyof typeof brands;
  const brand = brands[slug];
  if (!brand) notFound();
  return (
    <main className="brandScreen">
      <p>BRAND</p>
      <h1>{brand}</h1>
      <span data-slot="logo_on_light" />
      <span data-mark="tngo-badge">TNGO verified</span>
      <p className="brandLine">Official channel. Nothing listed yet.</p>
    </main>
  );
}
