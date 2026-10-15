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
  return <main className="officialChannelPage creatorChannel">
    <section className="creatorIdentity" aria-labelledby="creator-title">
      <div className="creatorIdentityCard">
        <div className="creatorMark">{profile.logo.image ? <img src={profile.logo.image} alt={profile.logo.alt} /> : null}</div>
        <div className="creatorIdentityCopy">
          <p className="creatorKicker">Creator channel</p>
          <h1 id="creator-title">{profile.name}</h1>
          <p>{profile.description}</p>
          <div className="creatorIdentityLinks">
            {profile.websiteUrl && <a href={profile.websiteUrl} target="_blank" rel="noopener noreferrer">Visit website</a>}
            <BrandSocialLinks slug={profile.slug} brandName={profile.name} />
          </div>
        </div>
      </div>
    </section>
    <CreatorFilms films={films} />
    {flares.length > 0 && <section className="creatorRow" id="creator-flares" aria-labelledby="creator-flares-title">
      <div className="creatorRowLabel"><h2 id="creator-flares-title">Flares</h2><p className="creatorRatio">4:5 photos</p></div>
      <div className="creatorRowBody">
        <p className="creatorFlareNote">Flares are photo posts. Share is Flip, like is Hit, dislike is Miss, save is Bunker.</p>
        <BrandFlares slug={profile.slug} brandName={profile.name} embedded surface="creator" sharePath={profile.channelPath} markSrc={profile.logo.image} markAlt={profile.logo.alt} />
      </div>
    </section>}
    <section className="creatorRow creatorRow--panel creatorRecord">
      {profile.updates.length > 0 && <div className="creatorUpdates" id="creator-updates">
        <h2>Updates</h2>
        {profile.updates.map(update => <a key={update.url + update.title} href={update.url} target="_blank" rel="noopener noreferrer"><h3>{update.title}</h3><p>{update.description}</p><b>Read more</b></a>)}
      </div>}
      <div className="creatorAbout" id="about-creator">
        <h2>About this channel</h2>
        <p>{profile.description}</p>
        {profile.disclosure ? <p>{profile.disclosure}</p> : null}
        {profile.relationshipDisclosure ? <p><b>Material relationship: </b>{profile.relationshipDisclosure}</p> : null}
        {profile.officialContactUrl ? <p><a href={profile.officialContactUrl} target="_blank" rel="noopener noreferrer">Contact</a></p> : null}
      </div>
    </section>
  </main>;
}
