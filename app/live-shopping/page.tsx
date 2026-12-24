import type { Metadata } from "next";
import React from "react";
import { getCustomerUser } from "../customer-auth";
import { liveShoppingFilms } from "../../lib/server/live-shopping";
import { showProgramme } from "../../lib/server/live-shows";
import { logError } from "../../lib/server/log";
import { AgeGateBoundary } from "../age-gate";
import Link from "../visitor-navigation";
import { LiveChannel } from "./live-channel";
import "./live-shopping.css";

export const metadata: Metadata = {
  title: "Live Shopping | TNGO TV",
  description:
    "The TNGO shopping channel: firearms, optics and gear shown at work by the brands that make them.",
  alternates: { canonical: "/live-shopping" },
};

export const dynamic = "force-dynamic";

export default async function LiveShoppingPage() {
  const [programme, films, viewer] = await Promise.all([
    showProgramme().catch((error) => {
      logError("live-shopping.programme", error);
      return { live: null, schedule: [], past: [] };
    }),
    liveShoppingFilms().catch((error) => {
      logError("live-shopping.films", error);
      return [];
    }),
    getCustomerUser(),
  ]);
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <AgeGateBoundary />
      <LiveChannel programme={programme} films={films} signedIn={Boolean(viewer)} />
      <section className="photoSection channelSection" aria-labelledby="channel-brands">
        <div className="tv-container photoSectionHead photoSectionHead--action">
          <div>
            <h2 id="channel-brands">Put your product on the channel</h2>
            <p>Bring the product and someone who knows it, and TNGO runs the show.</p>
          </div>
          <Link prefetch={false} href="/enquire?intent=advertising" className="tv-btn-lime">
            Talk to TNGO
          </Link>
        </div>
      </section>
    </main>
  );
}
