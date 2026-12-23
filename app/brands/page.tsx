import React from "react";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { PhotoHero, PointList } from "../ui/photo-page";
import "./brand-directory.css";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";

export const metadata: Metadata = {
  title: "Brands | TNGO TV",
  alternates: { canonical: "/brands" },
};

const BRAND_CAPABILITIES = [
  {
    title: "A channel you run",
    body: "Your product films, walkthroughs and launches on one page, under your name.",
  },
  {
    title: "Your films on your own site",
    body: "Embed the TNGO player on your product pages and see how often each film is played.",
  },
  {
    title: "Brand Studio",
    body: "Upload films, artwork and photo posts yourself. TNGO reviews them before they go live.",
  },
] as const;

export default async function BrandDirectoryPage() {
  const channels = await getVerifiedFoundingBrandChannels();
  const brands = channels
    .filter((channel) => channel.slug !== "proof-research")
    .map((channel) => {
      const logo = optimizedBrandLogo(channel.logo.hero);
      return {
        slug: channel.slug,
        name: channel.name,
        href: channel.channelPath,
        logo: logo.src,
        logoSet: logo.srcSet,
        still: channel.hero.image,
      };
    });

  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Brands"
        lede="Films, product launches and manuals from the companies that make the gear."
      >
        <a href="/enquire?intent=brand" className="tv-btn-lime">
          Start a channel
        </a>
        <a href="/watch" className="tv-btn-ghost photoHeroSecond">
          Watch brand films
        </a>
      </PhotoHero>

      <section id="directory" className="photoSection">
        <div className="tv-container">
          <h2>Channels</h2>
          {brands.length > 0 ? (
            <ul className="photoCards" data-columns="3">
              {brands.map((brand) => (
                <li key={brand.slug} className="brandCard">
                  <a href={brand.href} className="photoCard">
                    {brand.still ? (
                      <span className="photoCardMedia">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={brand.still} alt="" loading="lazy" />
                      </span>
                    ) : (
                      <span
                        className="tv-neutral-box photoCardMedia"
                        data-placecard="true"
                        aria-hidden="true"
                      />
                    )}
                    <div className="brandCardBar">
                      <h3>{brand.name}</h3>
                      {brand.logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={brand.logo}
                          srcSet={brand.logoSet || undefined}
                          sizes="130px"
                          alt=""
                          loading="lazy"
                        />
                      ) : null}
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="photoCards" data-columns="3">
              {[0, 1, 2].map((index) => (
                <li key={`brand-slot-${index}`} className="photoCard">
                  <span
                    className="tv-neutral-box photoCardMedia"
                    data-placecard="true"
                    aria-hidden="true"
                  />
                  <p>Brand channels appear here.</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section className="photoSection photoSection--raised">
        <div className="tv-container">
          <h2>For manufacturers</h2>
          <PointList points={BRAND_CAPABILITIES} />
          <div className="photoActions">
            <a href="/enquire?intent=brand" className="tv-btn-lime">
              Start a channel
            </a>
            <a href="/brand-channel-guide" className="tv-btn-ghost">
              Read the channel guide
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
