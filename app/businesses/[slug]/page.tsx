import { BrandSocialLinks } from "../../manufacturers/brand-social-links";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FrameFooter } from "../../frame-footer";
import { getPublishedBusinessProfile } from "../../../lib/server/business-public-profiles";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await getPublishedBusinessProfile((await params).slug);
  if (!profile) return {};
  return {
    title: profile.name + " | Business | TNGO TV",
    description: profile.description,
    alternates: { canonical: profile.channelPath },
    openGraph: { title: profile.name, description: profile.description, url: profile.channelPath, images: [{ url: profile.hero.image, alt: profile.hero.alt }] },
  };
}

function SlotRow({ href, title, detail }: { href?: string | null; title: string; detail?: string }) {
  const body = <><i aria-hidden="true" /><span>{title}{detail ? <small>{detail}</small> : null}</span></>;
  return href
    ? <a className="frameRow" href={href} target="_blank" rel="noopener noreferrer">{body}</a>
    : <div className="frameRow">{body}</div>;
}

export default async function BusinessPage({ params }: Props) {
  const profile = await getPublishedBusinessProfile((await params).slug);
  if (!profile) notFound();
  return (
    <main className="framePage businessFrame">
      <p className="frameKicker">Published business</p>
      <h1 id="business-title">{profile.name}</h1>
      <p className="frameIntro">{profile.description}</p>
      <div className="frameArtwork">
        {profile.hero.image ? (
          <div className="frameSlot frameBanner">
            <picture>
              <source media="(max-width:600px)" srcSet={profile.hero.mobileImage} />
              <img src={profile.hero.image} alt={profile.hero.alt} fetchPriority="high" />
            </picture>
          </div>
        ) : (
          <div className="frameSlot frameBanner" role="img" aria-label="Published banner">
            <p className="frameSlotLabel">Published banner</p>
          </div>
        )}
      </div>
      <section className="frameSection" aria-labelledby="business-identity">
        <h2 id="business-identity">Identity</h2>
        <article className="identityCard">
          <div className="identityMark">
            {profile.logo.image
              ? <img src={profile.logo.image} alt={profile.logo.alt} />
              : <p className="frameSlotLabel">Published mark</p>}
          </div>
          <p>{profile.name}</p>
        </article>
      </section>
      <section className="frameSection" id="about-business" aria-labelledby="about-business-heading">
        <h2 id="about-business-heading">About this business</h2>
        <p className="frameCopyText">{profile.description}</p>
        {profile.disclosure && <p className="frameCopyText">{profile.disclosure}</p>}
        {profile.relationshipDisclosure && <p className="frameCopyText"><b>Material relationship: </b>{profile.relationshipDisclosure}</p>}
      </section>
      <section className="frameSection" id="business-services" aria-labelledby="business-services-heading">
        <h2 id="business-services-heading">Products &amp; services</h2>
        {profile.services.length > 0
          ? profile.services.map((service, index) => <SlotRow key={index} href={service.url} title={service.title} detail={service.description} />)
          : <SlotRow title="Published service" />}
      </section>
      <section className="frameSection" id="business-updates" aria-labelledby="business-updates-heading">
        <h2 id="business-updates-heading">Stories &amp; updates</h2>
        {profile.updates.length > 0
          ? profile.updates.map((update, index) => <SlotRow key={index} href={update.url} title={update.title} detail={update.description} />)
          : <SlotRow title="Published update" />}
      </section>
      <section className="frameSection" id="business-contact" aria-labelledby="business-contact-heading">
        <h2 id="business-contact-heading">Contact &amp; enquiries</h2>
        <SlotRow href={profile.officialContactUrl} title={profile.officialContactUrl ? `Contact ${profile.name}` : "Contact this business"} />
        {profile.websiteUrl && <SlotRow href={profile.websiteUrl} title="Visit website" />}
        <BrandSocialLinks slug={profile.slug} brandName={profile.name} />
      </section>
      <FrameFooter />
    </main>
  );
}
