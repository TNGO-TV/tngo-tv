import Link from "next/link";
import { notFound } from "next/navigation";
import { getVerifiedFoundingBrandChannels } from "../../../lib/server/founding-brand-channels";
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
        <div className={`officialLogoSurface ${channel.logo.surface}`}>
          <picture>
            {lightLogo && <source media="(prefers-color-scheme: light)" srcSet={lightLogo} />}
            <img src={darkLogo ?? channel.logo.card} alt={channel.logo.alt} />
          </picture>
        </div>
        <div className="officialHeroCopy">
          <span className="officialVerified"><b>✓</b> TNGO Verified Brand</span>
          <p className="officialAuthorship">{channel.officialChannelDisclosure}</p>
          <h1>{channel.name}</h1>
          <p className="officialDescription">{channel.description}</p>
          <div className="officialActions">
            <Link href="/#brands">Browse founding brands</Link>
            <Link href="/#watch">Open TNGO player</Link>
          </div>
        </div>
      </section>

      <section className="officialPolicy">
        <article>
          <span>01</span>
          <h2>Official source</h2>
          <p>The brand name and official-channel authorship stay attached to every item.</p>
        </article>
        <article>
          <span>02</span>
          <h2>Private intake first</h2>
          <p>Supplied material remains private and draft-only until rights and release checks pass.</p>
        </article>
        <article>
          <span>03</span>
          <h2>Editorial remains separate</h2>
          <p>TNGO reviews and reporting appear outside this channel under independent editorial labels.</p>
        </article>
      </section>

      <OfficialMediaLibrary
        slug={channel.slug}
        brandName={channel.name}
        disclosure={channel.officialChannelDisclosure}
        logo={channel.logo.card}
        logoAlt={channel.logo.alt}
        logoSurface={channel.logo.surface}
      />

      <footer className="officialFooter">
        <p>Built for Freedom. Built for Independence. Built for Shooters.</p>
        <small>18+ · Official brand channel · No commerce</small>
      </footer>
    </main>
  );
}
