import React from "react";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";
import { LinkRows, Photo, PhotoHero, PointList } from "../ui/photo-page";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGO TV",
  description:
    "Start a conversation with TNGO TV about a campaign, sponsorship or official brand partnership.",
  alternates: { canonical: "/advertise" },
};

const ADVERTISING_PILLARS = [
  {
    title: "Who sees it",
    body: "Adults who came to TNGO for shooting sports, hunting and firearms. Members are verified before they join.",
  },
  {
    title: "What we report",
    body: "How often your placement ran and how often your films were played on TNGO.",
  },
  {
    title: "What you can advertise",
    body: "Firearms, optics, ammunition and outdoor gear. This site was built for them.",
  },
  {
    title: "Where the line is",
    body: "Sponsored work is labeled. Sponsors do not approve or change news coverage.",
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
        <PhotoHero
          title="Advertise on TNGO TV"
          lede="TNGO is a video and news site for shooting sports, hunting and firearms. Sponsor a match broadcast, a news section or an Academy course, or run your own channel."
          media={
            <Photo
              photo={{ name: "chassis", alt: "A precision rifle in a chassis, set on a tripod" }}
              sizes="(min-width: 900px) 68vw, 100vw"
              eager
            />
          }
        >
          <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
            Contact us about advertising
          </Link>
          <Link prefetch={false} href="/brands" className="tv-btn-ghost photoHeroSecond">
            See the brands on TNGO
          </Link>
        </PhotoHero>

        <section className="photoSection">
          <div className="tv-container">
            <h2>What you can sponsor</h2>
            <LinkRows rows={PLACEMENT_FORMATS} />
          </div>
        </section>

        <section className="photoSection photoSection--raised">
          <div className="tv-container">
            <h2>How advertising works here</h2>
            <PointList points={ADVERTISING_PILLARS} />
          </div>
        </section>

        <section className="photoSection">
          <div className="tv-container">
            <div className="photoSectionHead">
              <div>
                <h2>Sponsors do not buy coverage</h2>
                <p>
                  Every sponsorship and paid placement is labeled. Paying for one does not get you a
                  news story or a say in one.
                </p>
              </div>
              <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
                Contact us
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
