import { launchManufacturerById } from "../../../lib/domain/manufacturer-channels";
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
      <section className="brandChannelMasthead" aria-labelledby="brand-channel-title">
        <div className="brandChannelArtwork">
          <picture>
            {channel.hero.mobileImage && <source media="(max-width: 600px)" srcSet={channel.hero.mobileImage} />}
            <img src={channel.hero.image} alt={channel.hero.alt} fetchPriority="high" />
          </picture>
        </div>
        <div className="brandChannelIdentity">
          <div className={`brandChannelLogo brandChannelLogo--${channel.logo.surface}`}><img src={channel.logo.card} alt={channel.logo.alt} /></div>
          <div className="brandChannelCredentials">
            <span className="brandChannelVerified"><span aria-hidden="true">✓</span> Verified brand</span>
            {launchManufacturerById(channel.id) && <span className="brandChannelFounder">Founding brand</span>}
          </div>
          <h1 className="brandChannelTitle" id="brand-channel-title">{channel.name}</h1>
          <p className="brandChannelDescription">{channel.description}</p>
          <div className="brandChannelActions">
            <a href="#official-films">Watch videos</a>
            <a href={`${channel.channelPath}/library`}>Video library</a>
          </div>
        </div>
      </section>

      <nav className="officialChannelSections" aria-label={`${channel.name} channel sections`}>
        <a href="#official-films">Videos & photographs</a>
        <a href="#about-the-brand-channel">About</a>
        <a href="#contact-the-brand">Contact</a>
      </nav>
      {channel.slug === "hardy-rifles" && <span id="hardy-films" />}
      <div id="official-films"><OfficialMediaLibrary view="channel" slug={channel.slug} brandName={channel.name} disclosure={channel.officialChannelDisclosure} /></div>
      <BrandSocialLinks slug={channel.slug} brandName={channel.name} />

      <section className="officialEditorialSeparation" id="about-the-brand-channel">
        <span>OFFICIAL BRAND CHANNEL</span>
        <h2>About this channel</h2>
        <p>{channel.officialChannelDisclosure}</p>
        <p>This official channel contains material supplied by {channel.name}. Any TNGO review, investigation or field test appears outside this channel with its own editorial label and methods.</p>
        {channel.relationshipDisclosure && <p><b>Material relationship: </b>{channel.relationshipDisclosure}</p>}
      </section>

      {channel.slug === "hardy-rifles" && <span id="hardy-contact" />}
      <div id="contact-the-brand">
        <BrandContactForm
          slug={channel.slug}
          brandName={channel.name}
          recipients={channel.contact.recipients.map(({ id, label }) => ({ id, label }))}
          officialContactUrl={channel.contact.officialUrl}
        />
      </div>

      <footer className="officialFooter">

        <small>18+ · Official brand channel · No transactions on TNGO</small>
      </footer>
    </main>
  );
}
