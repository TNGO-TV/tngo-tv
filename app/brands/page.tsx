import React from "react";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { Photo, PhotoHero, PhotoSplit, type PagePhoto } from "../ui/photo-page";
import "./brand-directory.css";
import { logoOnWhite } from "../../lib/domain/brand-presentation";

export const metadata: Metadata = {
  title: "Brands | TNGO TV",
  alternates: { canonical: "/brands" },
};

/** Brands whose channel cover is only a logo on black get a photo of their product on this page. */
const productPhotos: Record<string, PagePhoto> = {
  "archon-firearms": { name: "archon-pistol", alt: "" },
  mdt: { name: "mdt-chassis", alt: "" },
};

export default async function BrandDirectoryPage() {
  const channels = await getVerifiedFoundingBrandChannels();
  const brands = channels
    .filter((channel) => channel.slug !== "proof-research")
    .map((channel) => {
      const logo = logoOnWhite(channel.logo);
      return {
        slug: channel.slug,
        name: channel.name,
        href: channel.channelPath,
        logo: logo.src,
        logoSet: logo.srcSet,
        photo: productPhotos[channel.slug],
        still: channel.hero.image,
      };
    });

  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Brands"
        lede="Films, launches and manuals, straight from the manufacturers."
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
                    {brand.photo ? (
                      <span className="photoCardMedia">
                        <Photo photo={brand.photo} sizes="(min-width: 900px) 420px, 92vw" />
                      </span>
                    ) : brand.still ? (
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
          <PhotoSplit
            flip
            title="Run your own channel"
            media={
              <Photo
                photo={{ name: "manufacturers", alt: "A man fires a rifle, brass in the air" }}
                sizes="(min-width: 900px) 55vw, 100vw"
              />
            }
          >
            <p>All of your films, walkthroughs and launches on one page, under your name.</p>
            <p>Play the same films on your own product pages and see how often they are watched.</p>
            <p>Upload it all yourself in Brand Studio. We check it before it goes live.</p>
            <div className="photoActions">
              <a href="/enquire?intent=brand" className="tv-btn-lime">
                Start a channel
              </a>
              <a href="/brand-channel-guide" className="tv-btn-ghost">
                Read the channel guide
              </a>
            </div>
          </PhotoSplit>
        </div>
      </section>
    </main>
  );
}
