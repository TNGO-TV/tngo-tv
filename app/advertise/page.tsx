import React from "react";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";
import { LinkCards, Photo, PhotoHero, PhotoSplit } from "../ui/photo-page";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGO TV",
  description:
    "Start a conversation with TNGO TV about a campaign, sponsorship or official brand partnership.",
  alternates: { canonical: "/advertise" },
};

const PLACEMENTS = [
  {
    title: "Live broadcasts",
    body: "Sponsor a live match broadcast, in front of viewers who tuned in to watch the shooting.",
    cta: "Sponsor a broadcast",
    href: "/enquire?intent=advertising",
    photo: {
      name: "broadcast-sponsor",
      alt: "A shooter fires a suppressed rifle, brass in the air",
    },
  },
  {
    title: "Homepage and news",
    body: "Launch a rifle, an optic or a new load on the TNGO homepage, or sponsor a section of TNGO News.",
    cta: "Book a placement",
    href: "/enquire?intent=advertising",
    photo: { name: "homepage-sponsor", alt: "A shooter aims a rifle in front of a burnt-out car" },
  },
  {
    title: "Brand channels",
    body: "Keep your films, product launches and manuals together on an official channel under your own name.",
    cta: "See brand channels",
    href: "/brands",
    photo: { name: "brand-channel", alt: "A kneeling shooter in camo aims a scoped rifle" },
  },
] as const;

export default function AdvertisePage() {
  return (
    <>
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface tv-surface-light">
        <PhotoHero
          title="Advertise on TNGO TV"
          lede="Put your brand in front of the people who shoot matches, hunt, and buy the gear to do it."
          media={
            <Photo
              photo={{
                name: "chassis",
                alt: "A precision rifle in a chassis, set on a tripod",
                banner: true,
              }}
              sizes="100vw"
              eager
            />
          }
        >
          <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
            Talk to us about advertising
          </Link>
          <Link prefetch={false} href="/brands" className="tv-btn-ghost photoHeroSecond">
            See brand channels
          </Link>
        </PhotoHero>

        <section className="photoSection">
          <div className="tv-container">
            <h2>Ways to advertise</h2>
            <LinkCards cards={PLACEMENTS} label="Ways to advertise" />
          </div>
        </section>

        <section className="photoSection photoSection--raised">
          <div className="tv-container">
            <PhotoSplit
              title="We run firearms and ammunition ads"
              media={
                <Photo
                  photo={{
                    name: "advertise-audience",
                    alt: "A man fires a pistol against the sky, brass in the air",
                  }}
                  sizes="(min-width: 900px) 55vw, 100vw"
                />
              }
            >
              <p>
                Most of the big ad platforms turn away guns and ammunition. TNGO was built for
                shooters, so we take both, along with optics, suppressors and outdoor gear.
              </p>
              <p>
                When your campaign ends, we send you the numbers: how often your ad ran and how
                often your films were played.
              </p>
              <p>
                Every sponsored film and story is labeled, so viewers always know who paid for it.
              </p>
              <div className="photoActions">
                <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
                  Talk to us about advertising
                </Link>
              </div>
            </PhotoSplit>
          </div>
        </section>
      </main>
    </>
  );
}
