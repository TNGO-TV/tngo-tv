import Link from "next/link";
import "../destination-visual.css";
import { DiscoveryFilter } from "../discovery-filter";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "The Brands Channel | TNGO TV",
  description: "Explore the founding verified official brand channels on TNGO TV.",
  alternates: { canonical: "/manufacturers" },
};

export default async function BrandDirectoryPage() {
  const [result] = await Promise.allSettled([getVerifiedFoundingBrandChannels()]);
  const channels = result.status === "fulfilled" ? result.value : [];
  return (
    <main className="brandDirectory">
      <header className="brandDirectoryIntro">
        <div><p>TNGO TV · THE BRANDS CHANNEL</p><h1>BEHIND THE BRANDS.</h1></div>
        <div><p>Films and photographs from verified brands. TNGO editorial coverage remains independent.</p><a href="/brand-channel-guide">Brand channel setup guide →</a></div>
      </header>
      {result.status === "rejected" && <p role="status">Brand channels could not load. <Link href="/manufacturers">Retry directory</Link></p>}
      <section aria-label="Verified brand channels">
        {channels.length > 0 && <DiscoveryFilter label="Search brands" className="brandDirectoryGrid" items={channels.map((channel) => ({ key: channel.slug, text: `${channel.name} ${channel.description}`, content: (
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
        ) }))} />}
        {result.status === "fulfilled" && channels.length === 0 && <p>No published brand channels are available. <a href="/watch">Return to Watch</a></p>}
      </section>
      <section className="destinationSection destinationLight" id="for-brands"><p className="eyebrow">WHY BRANDS JOIN</p><h2>A DIRECT CHANNEL.<br />CREDIBILITY INTACT.</h2><div className="destinationColumns"><article><h3>Recognisable identity.</h3><p>Your authentic brand, a separate verification badge and clear official-channel authorship. Viewers know when they are watching material supplied by your company.</p></article><article><h3>A place to return to.</h3><p>Keep product education, company stories and official films together. Give your audience a channel they can explore beyond a single social post.</p></article><article><h3>Independent context.</h3><p>Official channels sit alongside the wider TNGO network while remaining distinct from its reviews and reporting. Commercial access does not buy an editorial outcome.</p></article></div><div className="destinationActions"><Link className="darkButton" href="/manufacturers">Explore official channels →</Link><a href="mailto:hello@tngotv.com?subject=Official%20channel%20enquiry">Discuss your brand channel →</a></div></section>

      <section className="destinationSection" id="distribution"><div className="destinationSectionHead"><div><p className="eyebrow red">BEYOND A SINGLE PLATFORM</p><h2>YOUR CHANNEL.<br />YOUR AUDIENCE.</h2></div><div><p>TNGO brings official films into a dedicated viewing experience with their source clearly identified. Channel Studio lets contributors prepare distribution plans and submit them for review.</p><p>Want TNGO video on your own website? Talk to us about the proposed embedded-player offering and your site’s requirements. Self-service website embedding is not available yet; availability and permissions must be agreed before integration.</p><a href="mailto:hello@tngotv.com?subject=TNGO%20website%20embedding%20enquiry">Discuss website embedding →</a></div></div></section>

      <p className="destinationNote"><Link href="/advertise">Discuss advertising or sponsorship with TNGo →</Link></p>
    </main>
  );
}
