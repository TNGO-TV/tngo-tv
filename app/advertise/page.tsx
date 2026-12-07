import React from "react";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import { SiteHeader } from "../site-header";
import Link from "../figma-layouts/visitor-navigation";
import "./advertise-redesign.css";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGO TV",
  description:
    "Start a conversation with TNGO TV about a campaign, sponsorship or official brand partnership.",
  alternates: { canonical: "/advertise" },
};

const ADVERTISING_PILLARS = [
  {
    code: "01",
    label: "AUDIENCE",
    title: "Verified Adult Shooters",
    detail:
      "Every paid TNGO member is verified as a real adult person—eliminating anonymous bot impressions and click farms.",
  },
  {
    code: "02",
    label: "MEASUREMENT",
    title: "Transparent Campaign Data",
    detail:
      "First-party delivery metrics tied directly to real human playback and placement engagement across the network.",
  },
  {
    code: "03",
    label: "POLICY",
    title: "Built for the Industry",
    detail:
      "Run firearms, optics, ammunition, and outdoor gear campaigns without surprise ad-account bans or shadow throttling.",
  },
  {
    code: "04",
    label: "INTEGRITY",
    title: "Editorial Firewall",
    detail:
      "Every sponsored placement is clearly disclosed and kept strictly separate from independent TNGO Newsroom coverage.",
  },
] as const;

const PLACEMENT_FORMATS = [
  {
    code: "01",
    title: "Broadcast & Live Event Sponsorships",
    body: "Align your brand with TNGO Originals, precision rifle and practical pistol broadcasts, and match-day coverage.",
    cta: "Enquire about Broadcast Sponsorships",
    href: "/enquire?intent=advertising",
  },
  {
    code: "02",
    title: "Homepage & Newsroom Placements",
    body: "Feature official product launches in the Homepage Product Spotlight or sponsor curated Newsroom sections such as Brand Spotlight.",
    cta: "Enquire about Placements",
    href: "/enquire?intent=advertising",
  },
  {
    code: "03",
    title: "Official Brand Channels & Zin.Zan",
    body: "Pair your campaigns with an official manufacturer channel, embeddable TNGO Player hosting, and Zin.Zan retail discovery.",
    cta: "Explore Brand Channels",
    href: "/brands",
  },
] as const;

export default function AdvertisePage() {
  return (
    <>
      <AgeGateBoundary />
      <SiteHeader foundations />
      <main id="main-content" className="tngo-adv-r1">
        {/* 1. HERO */}
        <section className="border-b border-[#262A30] py-10 lg:py-16">
          <div className="adv-container">
            <div className="border border-[#262A30] bg-[#141619] p-6 sm:p-10 lg:p-14">
              <div className="max-w-3xl">
                <div className="adv-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                  <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                  <span>TNGO ADVERTISING · VERIFIED HUMAN REACH</span>
                </div>
                <h1 className="mt-3 text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
                  Reach Shooters With{" "}
                  <span className="block text-[#C8E600]">Independent Media.</span>
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#9CA3AF] sm:text-lg">
                  Put your hardware, optics, ammunition, and field gear in front of real verified
                  adult shooters across video broadcasts, news, and Academy—with transparent
                  reporting and zero platform censorship.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    prefetch={false}
                    href="/enquire?intent=advertising"
                    className="adv-btn-lime"
                  >
                    Start an Advertising Enquiry
                  </Link>
                  <Link prefetch={false} href="/brands" className="adv-btn-ghost">
                    Explore Official Brands
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. FOUR ADVERTISING STANDARDS */}
        <section className="border-b border-[#262A30] bg-[#0E1013] py-12 lg:py-16">
          <div className="adv-container">
            <div className="border-b border-[#262A30] pb-5">
              <p className="adv-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                THE TNGO STANDARD
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Accountable Reach Without Mainstream Restrictions
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {ADVERTISING_PILLARS.map((item) => (
                <article key={item.code} className="border border-[#262A30] bg-[#141619] p-6">
                  <div className="flex items-center justify-between gap-2">
                    <span className="adv-mono text-xs font-semibold text-[#C8E600]">
                      {item.code}
                    </span>
                    <span className="adv-mono text-[11px] text-[#9CA3AF]">{item.label}</span>
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{item.detail}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. SPONSORSHIP & PLACEMENT FORMATS */}
        <section className="border-b border-[#262A30] py-12 lg:py-16">
          <div className="adv-container">
            <div className="border-b border-[#262A30] pb-5">
              <p className="adv-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                CAMPAIGN FORMATS
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Sponsorships, Spotlights &amp; Official Brand Partnerships
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {PLACEMENT_FORMATS.map((fmt) => (
                <article
                  key={fmt.code}
                  className="flex flex-col justify-between border border-[#262A30] bg-[#141619]"
                >
                  <div className="p-6">
                    <span className="adv-mono text-xs font-semibold text-[#C8E600]">
                      {fmt.code}
                    </span>
                    <h3 className="mt-2 text-xl font-bold text-white">{fmt.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#9CA3AF]">{fmt.body}</p>
                  </div>
                  <div className="border-t border-[#262A30] px-6 py-4">
                    <Link
                      prefetch={false}
                      href={fmt.href}
                      className="adv-mono text-xs font-semibold text-[#C8E600] hover:text-white"
                    >
                      {fmt.cta} →
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. EDITORIAL SEPARATION FIREWALL & ENQUIRY CTA */}
        <section className="py-12 lg:py-16">
          <div className="adv-container">
            <div className="grid grid-cols-1 gap-8 border border-[#262A30] bg-[#141619] p-7 lg:grid-cols-12 lg:items-center lg:p-10">
              <div className="lg:col-span-7">
                <p className="adv-mono text-xs font-semibold tracking-wider text-[#C8E600]">
                  EDITORIAL SEPARATION FIREWALL
                </p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Clear Disclosure Protects Both Readers and Partners
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#9CA3AF]">
                  Partner sponsorships, featured brand spots, and advertising placements are always
                  explicitly labeled and never purchase editorial coverage or influence TNGO
                  Newsroom reporting.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
                <Link prefetch={false} href="/enquire?intent=advertising" className="adv-btn-lime">
                  Contact Advertising Desk
                </Link>
                <Link prefetch={false} href="/brand-channel-guide" className="adv-btn-ghost">
                  Brand Channel Guide
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
