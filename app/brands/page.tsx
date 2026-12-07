import React from "react";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import "./brands-redesign.css";

export const metadata: Metadata = {
  title: "Brands | TNGO TV",
  alternates: { canonical: "/brands" },
};

const BRAND_CAPABILITIES = [
  {
    code: "01",
    title: "Uncensored Official Channels",
    body: "Host manufacturer product films, technical walkthroughs, and launch broadcasts without algorithmic black screens or takedowns.",
  },
  {
    code: "02",
    title: "Embeddable TNGO Player",
    body: "Drop your TNGO video catalog straight onto product pages with first-party verified human playback analytics.",
  },
  {
    code: "03",
    title: "Zin.Zan Retail Connection",
    body: "Connect gear discovery directly to local retail availability and verified adult shooters across the network.",
  },
] as const;

export default async function BrandDirectoryPage() {
  const channels = await getVerifiedFoundingBrandChannels();
  const brands = channels.map((channel) => {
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
    <main id="main-content" className="tngo-brands-r1">
      {/* 1. HERO */}
      <section className="border-b border-[#262A30] py-10 lg:py-14">
        <div className="br-container">
          <div className="grid grid-cols-1 gap-8 border border-[#262A30] bg-[#141619] p-6 sm:p-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6">
              <div className="br-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                <span>OFFICIAL MANUFACTURER CHANNELS</span>
              </div>
              <h1 className="mt-3 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
                Brands
              </h1>
              <p className="mt-4 max-w-xl text-base leading-relaxed text-[#9CA3AF]">
                Explore verified firearms, optics, ammunition, and field gear manufacturers
                broadcasting directly to adult shooters on TNGO.TV.
              </p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a href="/brand-channel-guide" className="br-btn-lime">
                  Brand Channel Guide
                </a>
                <a href="/watch" className="br-btn-ghost">
                  Watch Brand Films
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              {brands.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {brands.slice(0, 4).map((brand) => (
                    <a
                      key={`hero-${brand.slug}`}
                      href={brand.href}
                      className="flex flex-col justify-between border border-[#262A30] bg-[#0B0C0E] transition-colors hover:border-[#C8E600]"
                    >
                      {brand.still ? (
                        <div className="aspect-video overflow-hidden border-b border-[#262A30]">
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
                          className="br-neutral-box aspect-video"
                          data-placecard="true"
                          aria-hidden="true"
                        />
                      )}
                      <div className="flex items-center justify-between gap-2 p-3.5">
                        <span className="text-sm font-bold text-white">{brand.name}</span>
                        <span className="br-mono text-[11px] font-semibold text-[#C8E600]">
                          Channel →
                        </span>
                      </div>
                    </a>
                  ))}
                </div>
              ) : (
                <div
                  className="br-neutral-box aspect-video border border-[#262A30]"
                  data-placecard="true"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. OFFICIAL BRAND CHANNELS DIRECTORY */}
      <section id="directory" className="border-b border-[#262A30] bg-[#0E1013] py-12 lg:py-16">
        <div className="br-container">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#262A30] pb-5">
            <div>
              <p className="br-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                VERIFIED DIRECTORY
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Official Brand Channels
              </h2>
            </div>
            {brands.length > 0 ? (
              <span className="br-mono border border-[#262A30] bg-[#141619] px-3 py-1 text-xs font-semibold text-[#C8E600]">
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
                  className="flex flex-col justify-between border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
                >
                  <div>
                    {brand.still ? (
                      <div className="aspect-video overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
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
                        className="br-neutral-box aspect-video"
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
                  <div className="flex items-center justify-between border-t border-[#262A30] px-5 py-3">
                    <span className="br-mono text-[11px] text-[#9CA3AF]">OFFICIAL CHANNEL</span>
                    <span className="br-mono text-[11px] font-semibold text-[#C8E600]">Open →</span>
                  </div>
                </a>
              ))}
            </div>
          ) : (
            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((index) => (
                <div key={`brand-slot-${index}`} className="border border-[#262A30] bg-[#141619]">
                  <div
                    className="br-neutral-box aspect-video"
                    data-placecard="true"
                    aria-hidden="true"
                  />
                  <div className="p-5">
                    <p className="text-xs text-[#9CA3AF]">Verified brand channels appear here.</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 3. MANUFACTURER CAPABILITIES */}
      <section className="py-12 lg:py-16">
        <div className="br-container">
          <div className="border-b border-[#262A30] pb-5">
            <p className="br-mono text-xs font-semibold tracking-wider text-[#C8E600]">
              FOR MANUFACTURERS
            </p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Direct Distribution Built for Industry Brands
            </h2>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {BRAND_CAPABILITIES.map((item) => (
              <article key={item.code} className="border border-[#262A30] bg-[#141619] p-6">
                <span className="br-mono text-xs font-semibold text-[#C8E600]">{item.code}</span>
                <h3 className="mt-2 text-xl font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{item.body}</p>
              </article>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border border-[#262A30] bg-[#141619] p-7">
            <div>
              <p className="br-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                OFFICIAL CHANNEL ONBOARDING
              </p>
              <h3 className="mt-1.5 text-xl font-bold text-white">
                Review Channel Requirements &amp; Embedding Specs
              </h3>
            </div>
            <a href="/brand-channel-guide" className="br-btn-lime">
              Open Brand Channel Guide
            </a>
          </div>
        </div>
      </section>
    </main>
  );
}
