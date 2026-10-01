import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../../lib/server/founding-brand-channels";
import { BrandContactForm } from "../brand-contact-form";
import { BrandSocialLinks } from "../brand-social-links";
import { OfficialMediaLibrary } from "../official-media-library";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const channels = await getVerifiedFoundingBrandChannels();
  const channel = channels.find((candidate) => candidate.slug === slug);
  if (!channel) return {};
  return {
    title: `${channel.name} Official Channel | TNGO TV`,
    description: channel.description,
    alternates: { canonical: channel.channelPath },
    openGraph: {
      title: `${channel.name} Official Channel | TNGO TV`,
      description: channel.description,
      url: channel.channelPath,
      images: [{ url: channel.hero.image, alt: channel.hero.alt }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${channel.name} Official Channel | TNGO TV`,
      description: channel.description,
      images: [channel.hero.image],
    },
  };
}

export default async function OfficialBrandChannelPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const channels = await getVerifiedFoundingBrandChannels();
  const channel = channels.find((candidate) => candidate.slug === slug);
  if (!channel) notFound();

  return (
    <main className="officialChannelPage">
      <section className="officialHero">
        <picture>
          {channel.hero.mobileImage && <source media="(max-width: 600px)" srcSet={channel.hero.mobileImage} />}
          <img className="officialHeroImage" src={channel.hero.image} alt={channel.hero.alt} style={{ objectPosition: channel.hero.position }} />
        </picture>
        <div className="officialHeroShade" />
        <div className="officialHeroCopy">
          <div className="officialIdentity">
            <div className="officialLogoSurface">
              <img src={channel.logo.hero} alt={channel.logo.alt} />
            </div>
            <div><span className="officialVerified"><b>✓</b> TNGO Verified Brand</span><p className="officialAuthorship">{channel.officialChannelDisclosure}</p></div>
          </div>
          <h1>{channel.name}</h1>
          <p className="officialDescription">Films and photographs from {channel.name}.</p>
          <div className="officialActions">
            <a href="#official-films">▶ Watch the films</a>
            <a href="#contact-the-brand">Contact the brand</a>
          </div>
        </div>
      </section>

      <nav className="officialChannelSections" aria-label={`${channel.name} channel sections`}>
        <a href="#official-films">Films & photographs</a>
        <a href="#about-the-brand-channel">About</a>
        <a href="#contact-the-brand">Contact</a>
      </nav>
      {channel.slug === "hardy-rifles" && <span id="hardy-films" />}
      <div id="official-films"><OfficialMediaLibrary view="channel" slug={channel.slug} brandName={channel.name} disclosure={channel.officialChannelDisclosure} /></div>
      <BrandSocialLinks slug={channel.slug} brandName={channel.name} />

      {channel.slug === "hardy-rifles" && <span id="hardy-contact" />}
      <div id="contact-the-brand">
        <BrandContactForm
          slug={channel.slug}
          brandName={channel.name}
          recipients={channel.contact.recipients.map(({ id, label }) => ({ id, label }))}
          officialContactUrl={channel.contact.officialUrl}
        />
      </div>

      <section className="officialEditorialSeparation" id="about-the-brand-channel">
        <span>TNGO EDITORIAL</span>
        <h2>About this channel</h2>
        <p>{channel.description}</p>
        <p>This official channel contains material supplied by {channel.name}. Any TNGO review, investigation or field test appears outside this channel with its own editorial label and methods.</p>
        {channel.relationshipDisclosure && <p><b>Material relationship: </b>{channel.relationshipDisclosure}</p>}
      </section>

      <footer className="officialFooter">

        <small>18+ · Official brand channel · No transactions on TNGO</small>
      </footer>
    </main>
  );
}
