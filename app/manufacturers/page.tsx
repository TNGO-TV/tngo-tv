import Link from "next/link";
import { DiscoveryFilter } from "../discovery-filter";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verified Brand Channels | TNGO TV",
  description: "Explore the founding verified official brand channels on TNGO TV.",
  alternates: { canonical: "/manufacturers" },
};

export default async function BrandDirectoryPage() {
  const [result] = await Promise.allSettled([getVerifiedFoundingBrandChannels()]);
  const channels = result.status === "fulfilled" ? result.value : [];
  return (
    <main className="brandDirectory">
      <header className="brandDirectoryIntro">
        <div><p>VERIFIED OFFICIAL CHANNELS</p><h1>Built by the brands.<br />Clearly labelled.</h1></div>
        <p>Authentic product films, education and company stories from four founding brands—kept visibly separate from TNGO reporting, reviews and editorial conclusions.</p>
      </header>
      {result.status === "rejected" && <p role="status">Brand channels could not load. <Link href="/manufacturers">Retry directory</Link></p>}
      <section aria-label="Verified brand channels">
        <DiscoveryFilter label="Search brands" className="brandDirectoryGrid" items={channels.map((channel) => ({ key: channel.slug, text: `${channel.name} ${channel.description}`, content: (
          <a className="brandDirectoryCard" href={channel.channelPath} key={channel.slug}>
            <img src={channel.hero.image} alt={channel.hero.alt} style={{ objectPosition: channel.hero.position }} />
            <span className="brandDirectoryShade" />
            <div className="brandDirectoryBody">
              <span className="brandDirectoryLogo"><img src={channel.logo.hero} alt={channel.logo.alt} /></span>
              <span className="brandDirectoryTrust"><b>✓ TNGO Verified Brand</b><span>{channel.officialChannelDisclosure}</span></span>
              <h2>{channel.name}</h2>
              <p>{channel.description}</p>
              <em>Open official channel →</em>
            </div>
          </a>
        ) }))} />
        {result.status === "fulfilled" && channels.length === 0 && <p>No published brand channels are available. <a href="/watch">Return to Watch</a></p>}
      </section>
    </main>
  );
}
