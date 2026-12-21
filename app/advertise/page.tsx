import React from "react";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGO TV",
  description:
    "Start a conversation with TNGO TV about a campaign, sponsorship or official brand partnership.",
  alternates: { canonical: "/advertise" },
};

const ADVERTISING_PILLARS = [
  {
    title: "Who sees it",
    detail:
      "Adults who came to TNGO for shooting sports, hunting and firearms. Members are verified before they join.",
  },
  {
    title: "What we report",
    detail: "How often your placement ran and how often your films were played on TNGO.",
  },
  {
    title: "What you can advertise",
    detail: "Firearms, optics, ammunition and outdoor gear. This site was built for them.",
  },
  {
    title: "Where the line is",
    detail: "Sponsored work is labeled. Sponsors do not approve or change news coverage.",
  },
] as const;

const PLACEMENT_FORMATS = [
  {
    title: "Match broadcasts and events",
    body: "Sponsor a TNGO broadcast or our coverage of a match.",
    cta: "Ask about broadcasts",
    href: "/enquire?intent=advertising",
  },
  {
    title: "Homepage and news",
    body: "Put a product launch on the homepage, or sponsor a section of TNGO News.",
    cta: "Ask about placements",
    href: "/enquire?intent=advertising",
  },
  {
    title: "Your own channel",
    body: "Run an official brand channel on TNGO, and play your TNGO films on your own site.",
    cta: "See brand channels",
    href: "/brands",
  },
] as const;

export default function AdvertisePage() {
  return (
    <>
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface">
        {/* 1. HERO */}
        <section className="border-b border-tv-line py-10 lg:py-16">
          <div className="tv-container">
            <div className="border border-tv-line bg-tv-panel p-6 sm:p-10 lg:p-14">
              <div className="max-w-3xl">
                <h1 className="mt-3 text-4xl font-bold leading-[1.04] tracking-[-0.03em] text-white sm:text-5xl lg:text-6xl">
                  Advertise on TNGO TV
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-relaxed text-tv-muted sm:text-lg">
                  TNGO is a video and news site for shooting sports, hunting and firearms. Sponsor a
                  match broadcast, a news section or an Academy course, or run your own channel.
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
                    Contact us about advertising
                  </Link>
                  <Link prefetch={false} href="/brands" className="tv-btn-ghost">
                    See the brands on TNGO
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. FOUR ADVERTISING STANDARDS */}
        <section className="border-b border-tv-line bg-[#0E1013] py-12 lg:py-16">
          <div className="tv-container">
            <div className="border-b border-tv-line pb-5">
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                How advertising works here
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {ADVERTISING_PILLARS.map((item) => (
                <article key={item.title} className="border border-tv-line bg-tv-panel p-6">
                  <h3 className="mt-3 text-lg font-bold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-tv-muted">{item.detail}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 3. SPONSORSHIP & PLACEMENT FORMATS */}
        <section className="border-b border-tv-line py-12 lg:py-16">
          <div className="tv-container">
            <div className="border-b border-tv-line pb-5">
              <h2 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                What you can sponsor
              </h2>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-3">
              {PLACEMENT_FORMATS.map((fmt) => (
                <article
                  key={fmt.title}
                  className="flex flex-col justify-between border border-tv-line bg-tv-panel"
                >
                  <div className="p-6">
                    <h3 className="mt-2 text-xl font-bold text-white">{fmt.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-tv-muted">{fmt.body}</p>
                  </div>
                  <div className="border-t border-tv-line px-6 py-4">
                    <Link
                      prefetch={false}
                      href={fmt.href}
                      className="tv-mono text-xs font-semibold text-tv-lime hover:text-white"
                    >
                      {fmt.cta}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 4. EDITORIAL SEPARATION FIREWALL & ENQUIRY CTA */}
        <section className="py-12 lg:py-16">
          <div className="tv-container">
            <div className="grid grid-cols-1 gap-8 border border-tv-line bg-tv-panel p-7 lg:grid-cols-12 lg:items-center lg:p-10">
              <div className="lg:col-span-7">
                <h2 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Sponsors do not buy coverage
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-tv-muted">
                  Every sponsorship and paid placement is labeled. Paying for one does not get you a
                  news story or a say in one.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
                <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
                  Contact us
                </Link>
                <Link prefetch={false} href="/brand-channel-guide" className="tv-btn-ghost">
                  Brand channel guide
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
