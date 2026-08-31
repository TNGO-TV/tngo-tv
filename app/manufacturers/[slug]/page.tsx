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
        <img className="officialHeroImage" src={channel.hero.image} alt={channel.hero.alt} style={{ objectPosition: channel.hero.position }} />
        <div className="officialHeroShade" />
        <div className="officialHeroCopy">
          <div className="officialIdentity">
            <div className={`officialLogoSurface officialLogoSurface-${channel.slug}`}>
              <img src={channel.logo.hero} alt={channel.logo.alt} />
            </div>
            <div><span className="officialVerified"><b>✓</b> TNGO Verified Brand</span><p className="officialAuthorship">{channel.officialChannelDisclosure}</p></div>
          </div>
          <h1>{channel.name}</h1>
          <p className="officialDescription">{channel.description}</p>
          <div className="officialActions">
            <a href="#official-films">Explore the official films</a>
            <a href="#contact-the-brand">Contact the brand</a>
          </div>
        </div>
      </section>

      <div id="official-films"><OfficialMediaLibrary slug={channel.slug} brandName={channel.name} disclosure={channel.officialChannelDisclosure} /></div>
      <BrandSocialLinks slug={channel.slug} brandName={channel.name} />

      <div id="contact-the-brand">
        <BrandContactForm
          slug={channel.slug}
          brandName={channel.name}
          recipients={channel.contact.recipients.map(({ id, label }) => ({ id, label }))}
          officialContactUrl={channel.contact.officialUrl}
        />
      </div>

      <section className="officialEditorialSeparation">
        <span>TNGO EDITORIAL</span>
        <h2>Independent coverage stays independent.</h2>
        <p>This official channel contains material supplied by {channel.name}. Any TNGO review, investigation or field test appears outside this channel with its own editorial label and methods.</p>
      </section>

      <footer className="officialFooter">
        <p>Built for Freedom. Built for Independence. Built for Shooters.</p>
        <small>18+ · Official brand channel · No transactions on TNGO</small>
      </footer>
    </main>
  );
}
