import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verified Brand Channels | TNGO TV",
  description: "Explore the founding verified official brand channels on TNGO TV.",
  alternates: { canonical: "/manufacturers" },
};

export default async function BrandDirectoryPage() {
  const channels = await getVerifiedFoundingBrandChannels();
  return (
    <main className="brandDirectory">
      <header className="brandDirectoryIntro">
        <div><p>VERIFIED OFFICIAL CHANNELS</p><h1>Built by the brands.<br />Clearly labelled.</h1></div>
        <p>Authentic product films, education and company stories from four founding brands—kept visibly separate from TNGO reporting, reviews and editorial conclusions.</p>
      </header>
      <section className="brandDirectoryGrid" aria-label="Verified brand channels">
        {channels.map((channel) => (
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
        ))}
      </section>
    </main>
  );
}
