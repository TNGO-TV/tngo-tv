import Link from "next/link";
import "../destination-visual.css";
import { DiscoveryFilter } from "../discovery-filter";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "The Brands Channel | TNGO TV",
  description: "Explore verified official brand channels on TNGO TV.",
  alternates: { canonical: "/brands" },
};

export default async function BrandDirectoryPage() {
  const [result] = await Promise.allSettled([getVerifiedFoundingBrandChannels()]);
  const channels = result.status === "fulfilled" ? result.value : [];
  return (
    <main className="brandDirectory">
      <header className="brandDirectoryIntro">
        <div><h1>Brands</h1></div>
        <div><a href="/brand-channel-guide">Brand channel setup guide →</a><p><Link href="/demo/brand">See your channel in the demo →</Link></p><p><Link href="/enquire?intent=brand">Start a TNGo brand-channel enquiry →</Link></p></div>
      </header>
      {result.status === "rejected" && <p role="status">Brand channels could not load. <Link href="/brands">Retry directory</Link></p>}
      <section id="brand-search" tabIndex={-1} aria-label="Verified brand channels">
        {channels.length > 0 && <DiscoveryFilter label="Search brands" className="brandDirectoryGrid" items={channels.map((channel) => ({ key: channel.slug, text: `${channel.name} ${channel.description}`, content: (
          <a className="brandDirectoryCard" href={channel.channelPath} key={channel.slug}>
            <img src={channel.hero.image} alt={channel.hero.alt} style={{ objectPosition: channel.hero.position }} />
            <span className="brandDirectoryShade" />
            <div className="brandDirectoryBody">
              <span className="brandDirectoryLogo"><img src={channel.logo.hero} alt={channel.logo.alt} /></span>
              <h2>{channel.name}</h2>
              <em>Open official channel →</em>
            </div>
          </a>
        ) }))} />}
        {result.status === "fulfilled" && channels.length === 0 && <p>No published brand channels are available. <a href="/watch">Return to Watch</a></p>}
      </section>
    </main>
  );
}
