import Link from "next/link";
import { notFound } from "next/navigation";
import { getVerifiedFoundingBrandChannels } from "../../../lib/server/founding-brand-channels";
import { BrandContactForm } from "../brand-contact-form";
import { OfficialMediaLibrary } from "../official-media-library";

export const dynamic = "force-dynamic";

export default async function OfficialBrandChannelPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const channels = await getVerifiedFoundingBrandChannels();
  const channel = channels.find((candidate) => candidate.slug === slug);
  if (!channel) notFound();

  const darkLogo = "dark" in channel.logo ? channel.logo.dark : undefined;
  const lightLogo = "light" in channel.logo ? channel.logo.light : undefined;

  return (
    <main className="officialChannelPage">
      <header className="officialTopbar">
        <Link className="officialTngoBrand" href="/" aria-label="TNGO TV home">
          <img src="/tngo-logo.png" alt="TNGO" />
          <span>TV</span>
        </Link>
        <nav aria-label="Official channel navigation">
          <Link href="/#brands">Brands</Link>
          <Link href="/#academy">Academy</Link>
          <Link href="/#creators">Creators</Link>
        </nav>
      </header>

      <section className="officialHero">
        <img className="officialHeroImage" src={channel.hero.image} alt={channel.hero.alt} style={{ objectPosition: channel.hero.position }} />
        <div className="officialHeroShade" />
        <div className="officialHeroCopy">
          <div className="officialIdentity">
            <div className={`officialLogoSurface ${channel.logo.surface}`}>
              <picture>
                {lightLogo && <source media="(prefers-color-scheme: light)" srcSet={lightLogo} />}
                <img src={darkLogo ?? channel.logo.card} alt={channel.logo.alt} />
              </picture>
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

      <section className="officialPolicy">
        <p><b>Official source</b><span>The brand’s authorship stays attached.</span></p>
        <p><b>Private intake first</b><span>Every supplied item remains draft-only.</span></p>
        <p><b>Editorial stays separate</b><span>TNGO reporting lives outside this channel.</span></p>
      </section>

      <div id="official-films"><OfficialMediaLibrary slug={channel.slug} brandName={channel.name} disclosure={channel.officialChannelDisclosure} /></div>

      <div id="contact-the-brand">
        <BrandContactForm brandName={channel.name} recipients={channel.contact.recipients} officialContactUrl={channel.contact.officialUrl} />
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
