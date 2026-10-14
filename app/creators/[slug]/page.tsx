import { BrandSocialLinks } from "../../manufacturers/brand-social-links";
import { getPublicCreatorFilms } from "../../../lib/server/public-creator-film";
import { CreatorFilms } from "./creator-films";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedCreatorProfile } from "../../../lib/server/creator-public-profiles";
export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await getPublishedCreatorProfile((await params).slug);
  if (!profile) return {};
  return {
    title: `${profile.name} | Creator | TNGO TV`, description: profile.description,
    alternates: { canonical: profile.channelPath },
    openGraph: { title: profile.name, description: profile.description, url: profile.channelPath, images: [{ url: profile.hero.image, alt: profile.hero.alt }] },
  };
}
export default async function CreatorPage({ params }: Props) {
  const profile = await getPublishedCreatorProfile((await params).slug);
  if (!profile) notFound();
  const films = await getPublicCreatorFilms(profile.slug);
  return <main className="officialChannelPage creatorChannel">
    <section className="brandChannelMasthead" aria-labelledby="creator-title">
      <div className="brandChannelArtwork"><picture>
        {profile.hero.mobileImage && <source media="(max-width: 600px)" srcSet={profile.hero.mobileImage} />}
        <img src={profile.hero.image} alt={profile.hero.alt} fetchPriority="high" />
      </picture></div>
      <div className="brandChannelIdentity">
        <div className="brandChannelLogo brandChannelLogo--light"><img src={profile.logo.image} alt={profile.logo.alt} /></div>
        <div className="brandChannelName"><h1 className="brandChannelTitle" id="creator-title">{profile.name}</h1></div>
        <div className="brandChannelLinks">{profile.websiteUrl && <a className="brandWebsite" href={profile.websiteUrl} target="_blank" rel="noopener noreferrer">Visit website <span aria-hidden="true">↗</span></a>}<BrandSocialLinks slug={profile.slug} brandName={profile.name} /></div>
      </div>
    </section>
    <nav className="brandChannelActions" aria-label="Creator page sections">
      <a href="#creator-films">Films &amp; series</a><a href="#creator-flares">Flares</a><a href={"/shop/creator/" + encodeURIComponent(profile.slug)}>Merchandise</a><a href="#about-creator">About</a>
      {profile.updates.length > 0 && <a href="#creator-updates">Updates</a>}
      {profile.officialContactUrl && <a href={profile.officialContactUrl} target="_blank" rel="noopener noreferrer">Contact <span aria-hidden="true">↗</span></a>}
    </nav>
    <CreatorFilms films={films} />
    {profile.updates.length > 0 && <section className="brandUpdates" id="creator-updates" aria-label="Creator updates">
      {profile.updates.map(update => <a key={update.url + update.title} href={update.url} target="_blank" rel="noopener noreferrer"><h2>{update.title}</h2><p>{update.description}</p><b>Read more <span aria-hidden="true">↗</span></b></a>)}
    </section>}
    <section className="officialEditorialSeparation" id="about-creator"><h2>About {profile.name}</h2><p>{profile.description}</p><p>{profile.disclosure}</p>{profile.relationshipDisclosure && <p><b>Material relationship: </b>{profile.relationshipDisclosure}</p>}</section>
  </main>;
}
