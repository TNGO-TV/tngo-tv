import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";
import { BrandContactForm } from "../manufacturers/brand-contact-form";
import { BrandMedia } from "./brand-media";
import { BrandFollowPreview } from "./brand-follow-preview";

export function BrandPageTemplate({ channel }: { channel: VerifiedFoundingBrandChannel }) {
  const website = channel.websiteUrl || new URL(channel.contact.officialUrl).origin;
  return <main className="brandBaselineChannel" data-brand={channel.slug}>
    <section className="brandBaselineHero" aria-labelledby="brand-title">
      <picture className="brandBaselineArtwork">{channel.hero.mobileImage && <source media="(max-width:700px)" srcSet={channel.hero.mobileImage} />}<img src={channel.hero.image} alt={channel.hero.alt} fetchPriority="high" style={{ objectPosition: channel.hero.position }} /></picture>
      <div className="brandBaselineIdentity">
        <div className="brandBaselineHeading"><img className="brandBaselineLogo" src={channel.logo.hero} alt={channel.logo.alt} /><div><p className="brandVerified">OFFICIAL CHANNEL · VERIFIED</p><h1 id="brand-title">{channel.name}</h1></div></div>
        <p className="brandBaselineDescription"><span className="brandDescriptionStandard">{channel.slug === "hardy-rifles" ? "Founded in 2008 by former NZ Army weapons engineer Dan Hardy. Rifles designed and built in Palmerston North, New Zealand." : channel.description}</span><span className="brandDescriptionTv">{channel.slug === "hardy-rifles" ? "Rifles designed and built in Palmerston North, New Zealand, since 2008." : channel.description.split(/(?<=\.)\s+/)[0]}</span></p>
        <nav className="brandBaselineActions" aria-label={channel.name + " channel actions"}><a className="brandPrimaryAction" href="#brand-films"><img className="brandWatchIcon" src="/brands/ui/watch-films.png" width="26" height="26" alt="" />Watch films</a><BrandFollowPreview /><a className="brandShopAction" href={website} target="_blank" rel="noopener noreferrer"><span className="brandShopDesktop">Shop Now ↗</span><span className="brandShopPhone">Shop ↗</span></a><a className="brandContactAction" href="#brand-contact">Contact</a></nav>
        <div className="brandBaselineSocial"><a href={website} target="_blank" rel="noopener noreferrer">{new URL(website).hostname.replace(/^www\./, "")}</a>{channel.socialLinks?.map(link => <a key={link.profileUrl} href={link.profileUrl} target="_blank" rel="noopener noreferrer" aria-label={channel.name + " on " + link.label}>{link.label}</a>)}</div>
      </div>
    </section>
    <p className="brandTvHint" aria-label="TV controls; playback unavailable while video placeholders are displayed">◀ ▶ ▲ ▼ move · OK plays · Back returns</p>
    <BrandMedia key={channel.slug} slug={channel.slug} brandName={channel.name} excludeImagePaths={[channel.hero.image, channel.hero.mobileImage]} />
    <section className="brandBaselineAbout" id="brand-about"><div><h2>About {channel.name}</h2><p>{channel.description}</p></div>{channel.relationshipDisclosure && <aside><h3>Material relationship</h3><p><span className="brandDisclosureStandard">{channel.relationshipDisclosure}</span><span className="brandDisclosurePhone">{channel.slug === "hardy-rifles" ? "Material relationship: a company related to TNGO is Hardy Rifles' U.S. distributor. This does not control TNGO editorial coverage." : "Material relationship: " + channel.relationshipDisclosure}</span></p></aside>}</section>
    <div id="brand-contact"><BrandContactForm baseline slug={channel.slug} brandName={channel.name} officialContactUrl={channel.contact.officialUrl} recipients={channel.contact.recipients.map(({ id, label }) => ({ id, label }))} /></div>
  </main>;
}
