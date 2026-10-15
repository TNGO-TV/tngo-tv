import { BrandFlares } from "../../manufacturers/brand-flares";
import { BrandSocialLinks } from "../../manufacturers/brand-social-links";
import { isFourByFive } from "../../../lib/domain/mobile-catalogue";
import { listPublicFlares } from "../../../lib/server/brand-flares";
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
  let flares: Awaited<ReturnType<typeof listPublicFlares>> = [];
  try {
    flares = (await listPublicFlares(profile.slug)).filter((row) => isFourByFive({ width: Number(row.width), height: Number(row.height) }));
  } catch { flares = []; }
  const stories = films.some((film) => film.shortForm);
  const shopPath = "/shop/creator/" + encodeURIComponent(profile.slug);
  return <main className="officialChannelPage creatorChannel">
    <section className="creatorMasthead" aria-labelledby="creator-title">
      <div className="creatorMastheadCopy">
        <p className="eyebrow">Creator</p>
        <h1 id="creator-title">{profile.name}</h1>
        <p>{profile.description}</p>
        <div className="creatorMastheadLinks">{profile.websiteUrl && <a href={profile.websiteUrl} target="_blank" rel="noopener noreferrer">Visit website <span aria-hidden="true">↗</span></a>}<BrandSocialLinks slug={profile.slug} brandName={profile.name} /></div>
      </div>
      <div className="creatorMastheadArt"><picture>
        {profile.hero.mobileImage && <source media="(max-width: 800px)" srcSet={profile.hero.mobileImage} />}
        <img src={profile.hero.image} alt={profile.hero.alt} fetchPriority="high" />
      </picture></div>
    </section>
    <nav className="creatorSectionNav" aria-label="Creator page sections">
      <a href="#creator-films">Films</a>{stories && <a href="#creator-stories">Stories</a>}{flares.length > 0 && <a href="#creator-flares">Flares</a>}<a href={shopPath}>Merchandise</a><a href="#about-creator">About</a>
      {profile.updates.length > 0 && <a href="#creator-updates">Updates</a>}
      {profile.officialContactUrl && <a href={profile.officialContactUrl} target="_blank" rel="noopener noreferrer">Contact <span aria-hidden="true">↗</span></a>}
    </nav>
    <CreatorFilms films={films} />
    {flares.length > 0 && <section className="creatorFilmLibrary" id="creator-flares" aria-labelledby="creator-flares-title"><p className="eyebrow">Posts · 4:5</p><h2 id="creator-flares-title">Flares</h2><BrandFlares slug={profile.slug} brandName={profile.name} embedded /></section>}
    {profile.updates.length > 0 && <section className="brandUpdates" id="creator-updates" aria-label="Creator updates">
      {profile.updates.map(update => <a key={update.url + update.title} href={update.url} target="_blank" rel="noopener noreferrer"><h2>{update.title}</h2><p>{update.description}</p><b>Read more <span aria-hidden="true">↗</span></b></a>)}
    </section>}
    <section className="officialEditorialSeparation" id="about-creator"><h2>About</h2><p>{profile.description}</p><p>{profile.disclosure}</p>{profile.relationshipDisclosure && <p><b>Material relationship: </b>{profile.relationshipDisclosure}</p>}<p className="creatorAboutLinks">{profile.officialContactUrl && <a href={profile.officialContactUrl} target="_blank" rel="noopener noreferrer">Contact</a>}<a href={shopPath}>Merchandise</a></p></section>
  </main>;
}
