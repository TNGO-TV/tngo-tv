import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { SiteHeader } from "../../site-header";
import { DEMO_TOURS, isDemoAudience } from "../../../lib/domain/demo-tours";
import { DemoExperience } from "../demo-experience";
import "../demo.css";

type Props = { params: Promise<{ audience: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { audience } = await params;
  if (!isDemoAudience(audience)) return { title: "Demo | TNGO TV" };
  const tour = DEMO_TOURS[audience];
  return { title: `${tour.headline} | TNGO TV demo`, description: tour.intro, alternates: { canonical: tour.path } };
}

export default async function DemoPage({ params }: Props) {
  const { audience } = await params;
  if (!isDemoAudience(audience)) notFound();
  const tour = DEMO_TOURS[audience];
  return <><SiteHeader /><main className="demoMain">
    <header className="demoHeader"><Link href="/demo" className="demoBack">← All demos</Link><p className="demoEyebrow">{tour.label.toUpperCase()} DEMO</p><h1>{tour.headline}</h1><p>{tour.intro}</p></header>
    <DemoExperience audience={audience} />
  </main></>;
}
