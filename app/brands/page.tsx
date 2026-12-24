import React from "react";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { Photo, PhotoHero, PhotoSplit } from "../ui/photo-page";
import "./brand-directory.css";
import { logoOnWhite } from "../../lib/domain/brand-presentation";

export const metadata: Metadata = {
  title: "Brands | TNGO TV",
  alternates: { canonical: "/brands" },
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
        still: channel.hero.image,
      };
    });

  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <PhotoHero
        title="Brands"
        lede="Watch the films, see the new products and find the manuals from the companies that make them."
        media={
          <Photo
            photo={{
              name: "brands-hero",
              alt: "A man in shooting glasses aims a compact carbine in an old mill",
              banner: true,
            }}
            sizes="100vw"
            eager
          />
        }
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
                photo={{ name: "manufacturers", alt: "A man in ear and eye protection aims a rifle on an outdoor range" }}
                sizes="(min-width: 900px) 55vw, 100vw"
              />
            }
          >
            <p>
              Everything you make goes on one page under your own name: films, walkthroughs and
              product launches.
            </p>
            <p>
              Play your TNGO films on your own product pages too, and see how often each one is
              watched.
            </p>
            <p>
              You upload films, artwork and photo posts in Brand Studio. We review them before they
              go live.
            </p>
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
