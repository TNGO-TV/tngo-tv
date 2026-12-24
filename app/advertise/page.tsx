import React from "react";
import type { Metadata } from "next";
import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";
import { Photo, PhotoHero } from "../ui/photo-page";

export const metadata: Metadata = {
  title: "Advertising & sponsorship enquiries | TNGO TV",
  description:
    "Start a conversation with TNGO TV about a campaign, sponsorship or official brand partnership.",
  alternates: { canonical: "/advertise" },
};

export default function AdvertisePage() {
  return (
    <>
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface tv-surface-light">
        <PhotoHero
          title="Advertise on TNGO TV"
          lede="TNGO is a video and news site for shooting sports, hunting and firearms."
          media={
            <Photo
              photo={{ name: "chassis", alt: "A precision rifle in a chassis, set on a tripod" }}
              sizes="100vw"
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
            <h2>Sponsorship and advertising</h2>
            <p>
              Sponsor a match broadcast, a news section or an Academy course, or run your own brand
              channel.
            </p>
            <div className="photoActions">
              <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
                Contact advertising
              </Link>
              <Link prefetch={false} href="/enquire?intent=brand" className="tv-btn-ghost">
                Start a brand channel
              </Link>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
