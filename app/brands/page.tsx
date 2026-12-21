import React from "react";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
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
      {/* 1. HERO */}
      <section className="border-b border-tv-line py-10 lg:py-14">
        <div className="tv-container">
          <div className="grid grid-cols-1 gap-8 border border-tv-line bg-tv-panel p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <h1 className="mt-3 text-4xl font-bold leading-[1.08] text-white sm:text-5xl lg:text-6xl">
                Brands
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-tv-muted">
                Films, product launches and manuals from the companies that make the gear.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a href="/brand-channel-guide" className="tv-btn-lime">
                  Start a channel
                </a>
                <a href="/watch" className="tv-btn-ghost">
                  Watch brand films
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              {brands.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {brands.map((brand) => (
                    <a
                      key={`hero-${brand.slug}`}
                      href={brand.href}
                      className="flex flex-col justify-between border border-tv-line bg-tv-ink transition-colors hover:border-tv-lime"
                    >
                      {brand.still ? (
                        <div className="aspect-video overflow-hidden border-b border-tv-line">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={brand.still}
                            alt={brand.name}
                            loading="lazy"
                            className="h-full w-full object-cover object-center"
                          />
                        </div>
                      ) : (
                        <div
                          className="tv-neutral-box aspect-video"
                          data-placecard="true"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2 p-3.5">
                        <span className="text-sm font-bold text-white">{brand.name}</span>
                      </div>
                    </a>
                  ))}
                </div>
              ) : (
                <div
                  className="tv-neutral-box aspect-video border border-tv-line"
                  data-placecard="true"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. OFFICIAL BRAND CHANNELS DIRECTORY */}
      <section id="directory" className="border-b border-tv-line bg-tv-raised py-12 lg:py-16">
        <div className="tv-container">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-tv-line pb-5">
            <div>
              <h2 className="mt-1 text-2xl font-bold text-white sm:text-3xl">Channels</h2>
            </div>
            {brands.length > 0 ? (
              <span className="tv-mono border border-tv-line bg-tv-panel px-3 py-1 text-sm font-semibold text-tv-lime">
                {brands.length} {brands.length === 1 ? "Channel" : "Channels"}
              </span>
            ) : null}
          </div>

          {brands.length > 0 ? (
            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {brands.map((brand) => (
                <a
                  key={brand.slug}
                  href={brand.href}
                  className="flex flex-col justify-between border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
                >
                  <div>
                    {brand.still ? (
                      <div className="aspect-video overflow-hidden border-b border-tv-line bg-tv-ink">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={brand.still}
                          alt={brand.name}
                          loading="lazy"
                          className="h-full w-full object-cover object-center"
                        />
                      </div>
                    ) : (
                      <div
                        className="tv-neutral-box aspect-video"
                        data-placecard="true"
                        aria-hidden="true"
                      />
                    )}
                    <div className="p-5">
                      {brand.logo ? (
                        <div className="mb-3 flex h-8 items-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={brand.logo}
                            srcSet={brand.logoSet || undefined}
                            alt={brand.name}
                            loading="lazy"
                            className="max-h-8 w-auto max-w-[160px] object-contain"
                          />
                        </div>
                      ) : null}
                      <h3 className="text-lg font-bold text-white">{brand.name}</h3>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-tv-line px-5 py-3">
                    <span className="tv-mono text-sm font-semibold text-tv-lime">Open channel</span>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={`brand-slot-${index}`} className="border border-tv-line bg-tv-panel">
                  <div
                    className="tv-neutral-box aspect-video"
                    data-placecard="true"
                    aria-hidden="true"
                  />
                  <div className="p-5">
                    <p className="text-sm text-tv-muted">Brand channels appear here.</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. MANUFACTURER CAPABILITIES */}
      <section className="py-12 lg:py-16">
        <div className="tv-container">
          <div className="border-b border-tv-line pb-5">
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              For manufacturers
            </h2>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {BRAND_CAPABILITIES.map((item) => (
              <article key={item.title} className="border border-tv-line bg-tv-panel p-6">
                <h3 className="mt-2 text-xl font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-tv-muted">{item.body}</p>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border border-tv-line bg-tv-panel p-7">
            <div>
              <h3 className="mt-1.5 text-xl font-bold text-white">
                What you need to start a channel
              </h3>
            </div>
            <a href="/brand-channel-guide" className="tv-btn-lime">
              Read the channel guide
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
