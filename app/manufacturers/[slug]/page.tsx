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
          <div className="brandChannelName"><h1 className="brandChannelTitle" id="brand-channel-title">{channel.name}</h1><svg className="brandVerifiedBullet" role="img" aria-label="Verified brand" width="12" height="26" viewBox="0 0 12 26"><path fill="#d5ad56" d="M6 1C4 3 2 6 2 10v10h8V10c0-4-2-7-4-9Z" /><path fill="#a47a2e" d="M1 21h10v4H1z" /><path fill="#f6dda0" d="M4 7h1v12H4z" /></svg></div>
          <div className="brandChannelLinks"><a className="brandWebsite" href={channel.websiteUrl || new URL(channel.contact.officialUrl).origin} target="_blank" rel="noopener noreferrer">{new URL(channel.websiteUrl || channel.contact.officialUrl).hostname.replace(/^www\./, "")} <span aria-hidden="true">↗</span></a><BrandSocialLinks slug={channel.slug} brandName={channel.name} initialLinks={channel.socialLinks} /></div>
        </div>
      </section>

      <nav className="brandChannelActions" aria-label={`${channel.name} channel sections`}>
        <a href="#official-films">Watch Videos</a>
        <a href="#about-the-brand-channel">About</a>
        <a href="#contact-the-brand">Contact</a>
        <a href={channel.websiteUrl || new URL(channel.contact.officialUrl).origin} target="_blank" rel="noopener noreferrer">Shop Now <span aria-hidden="true">↗</span></a>
      </nav>
      {channel.slug === "hardy-rifles" && <span id="hardy-films" />}
      <div id="official-films"><OfficialMediaLibrary view="channel" slug={channel.slug} brandName={channel.name} disclosure={channel.officialChannelDisclosure} initialFeaturedIds={channel.featuredVideoIds} userExperienceIds={channel.userExperienceVideoIds} excludeImagePaths={[channel.hero.image, channel.hero.mobileImage]} markSrc={channel.logo.card} markAlt={channel.logo.alt} sharePath={channel.channelPath} /></div>
      {Boolean(channel.updates?.length) && <section className="brandUpdates" aria-label="Brand updates">{channel.updates?.slice(0, 3).map(update => <a key={update.url + update.title} href={update.url} target="_blank" rel="noopener noreferrer"><h2>{update.title}</h2><p>{update.description}</p><b>Read more ↗</b></a>)}</section>}

      <section className="officialEditorialSeparation" id="about-the-brand-channel">
        <h2>About {channel.name}</h2>
        <p>{channel.description}</p>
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

    </main>
  );
}
