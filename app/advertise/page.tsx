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
    body: "Sponsor a match broadcast.",
    cta: "Sponsor a broadcast",
    href: "/enquire?intent=advertising",
    photo: {
      name: "broadcast-sponsor",
      alt: "A shooter fires a suppressed rifle, brass in the air",
    },
  },
  {
    title: "Homepage and news",
    body: "Launch a product or sponsor news.",
    cta: "Book a placement",
    href: "/enquire?intent=advertising",
    photo: { name: "homepage-sponsor", alt: "A shooter aims a rifle in front of a burnt-out car" },
  },
  {
    title: "Brand channels",
    body: "Put all of your films in one place.",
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
          lede="Put your brand in front of people who shoot, hunt and buy gear."
          media={
            <Photo
              photo={{ name: "chassis", alt: "A precision rifle in a chassis, set on a tripod" }}
              sizes="100vw"
              eager
            />
          }
        >
          <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
            Talk to advertising
          </Link>
          <Link prefetch={false} href="/brands" className="tv-btn-ghost photoHeroSecond">
            See our brands
          </Link>
        </PhotoHero>

        <section className="photoSection">
          <div className="tv-container">
            <h2>Sponsorship and advertising</h2>
            <LinkCards cards={PLACEMENTS} label="Sponsorship and advertising" />
          </div>
        </section>

        <section className="photoSection photoSection--raised">
          <div className="tv-container">
            <PhotoSplit
              title="Reach people who buy guns and gear"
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
              <p>Firearms, optics, ammunition and outdoor brands are welcome.</p>
              <p>We report how often your ad ran and how often your films played.</p>
              <p>Paid content is marked as sponsored. Our news team picks its own stories.</p>
              <div className="photoActions">
                <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
                  Talk to advertising
                </Link>
              </div>
            </PhotoSplit>
          </div>
        </section>
      </main>
    </>
  );
}
