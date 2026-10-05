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
  const { slug } = await params;
  const brand = brands[slug as keyof typeof brands];
  return brand ? { title: `${brand} | TNGO TV`, alternates: { canonical: `/brands/${slug}` } } : {};
}

export default async function BrandChannelPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const brand = brands[slug as keyof typeof brands];
  if (!brand) notFound();
  return (
    <main className="brandScreen">
      <section aria-label={brand}>
        <p>BRAND</p>
        <h1>{brand}</h1>
        <p className="brandLine">Official channel. Nothing listed yet.</p>
        <span data-slot="logo_on_light" aria-label="Logo slot. The badge is not part of the logo." />
        <span data-mark="tngo-badge">TNGO verified</span>
        <nav aria-label="Brands">
          <a href="/">Home</a>
          {Object.entries(brands).map(([key, name]) => <a key={key} href={`/brands/${key}`} aria-current={key === slug ? "page" : undefined}>{name}</a>)}
        </nav>
      </section>
    </main>
  );
}
