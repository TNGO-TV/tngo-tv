import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../../site-header";
import { AgeGateBoundary } from "../../age-gate";
import { ShortFormDiscovery } from "./discovery";
import "./discovery.css";

export const metadata: Metadata = {
  title: "Flares | TNGO TV",
  description: "Discover reviewed vertical videos from TNGO creators and official brand channels.",
  alternates: { canonical: "/watch/short-form" },
};

export default async function ShortFormPage({ searchParams }: { searchParams: Promise<{ channel?: string | string[] }> }) {
  const params = await searchParams;
  const channel = typeof params.channel === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(params.channel) && params.channel.length <= 100 ? params.channel : undefined;
  return <><AgeGateBoundary /><SiteHeader /><div className="shortDiscoveryAccent" aria-hidden="true" /><main className="shortDiscoveryPage">
    <header className="shortDiscoveryIntro"><p>WATCH TNGO</p><h1>Flares</h1><p>Quick watches from creators and official brand channels.</p><nav aria-label="Watch formats"><Link href="/watch">All films</Link><Link href="/watch/short-form" aria-current="page">Flares</Link></nav></header>
    {channel && <p className="shortDiscoveryFilter">Showing one channel. <Link href="/watch/short-form">Explore all channels</Link></p>}
    <ShortFormDiscovery key={channel || "all"} channel={channel} />
  </main></>;
}
