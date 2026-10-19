import { BrandFlares } from "../../manufacturers/brand-flares";
import { isFourByFive } from "../../../lib/domain/mobile-catalogue";
import { listPublicFlares } from "../../../lib/server/brand-flares";
import { getPublicCreatorFilms } from "../../../lib/server/public-creator-film";
import { CreatorFilms } from "./creator-films";
import { CreatorHero, CreatorPlaceholderTiles } from "../creator-rows";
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
    <CreatorHero id="creator-hero-title" title={profile.name} />
    <section className="creatorIdentity" aria-labelledby="creator-title">
      <div className="creatorIdentityCard">
        <div className="creatorMark">{profile.logo.image ? <img src={profile.logo.image} alt={profile.logo.alt} /> : null}</div>
        <div className="creatorIdentityCopy">
          <h2 id="creator-title">{profile.name}</h2>
          {profile.websiteUrl ? <div className="creatorIdentityLinks"><a href={profile.websiteUrl} target="_blank" rel="noopener noreferrer">Website</a></div> : null}
        </div>
      </div>
    </section>
    <CreatorFilms films={films} />
    <section className="creatorRow" id="creator-flares" aria-labelledby="creator-flares-title">
      <div className="creatorRowLabel"><h2 className="creatorSrOnly" id="creator-flares-title">Flares</h2></div>
      <div className="creatorRowBody">{flares.length > 0 ? <BrandFlares slug={profile.slug} brandName={profile.name} embedded /> : <CreatorPlaceholderTiles kind="flare" />}</div>
    </section>
  </main>;
}
