import type { Metadata } from "next";
import React from "react";
import { visibleHomeMedia } from "../../lib/domain/home-editorial";
import { publishedHomeMedia } from "../../lib/server/home-editorial";
import { showProgramme } from "../../lib/server/live-shows";
import { logError } from "../../lib/server/log";
import { listPublishedHotspotScenes } from "../../lib/server/shop-hotspots";
import { AgeGateBoundary } from "../age-gate";
import { ShopHotspots } from "../components/shop-hotspots";
import { getCustomerUser } from "../customer-auth";
import Link from "../visitor-navigation";
import { LiveChannel } from "./live-channel";
import "../ui/photo-page.css";
import "./live-shopping.css";

export const metadata: Metadata = {
  title: "Live Shopping | TNGO TV",
  description: "Live product drops and interactive shoppable video on TNGO TV, powered by Zin.Zan.",
  alternates: { canonical: "/live-shopping" },
};

export const dynamic = "force-dynamic";

export default async function LiveShoppingPage() {
  const [programme, homeMedia, hotspotScenes, viewer] = await Promise.all([
    showProgramme().catch((error) => {
      logError("live-shopping.programme", error);
      return { live: null, schedule: [], past: [] };
    }),
    publishedHomeMedia().catch((error) => {
      logError("live-shopping.explainer", error);
      return [];
    }),
    listPublishedHotspotScenes("live-shopping").catch((error) => {
      logError("live-shopping.hotspots", error);
      return [];
    }),
    getCustomerUser(),
  ]);
  const explainer = visibleHomeMedia(homeMedia).find(
    (item) => item.slot === "live-shopping-explainer",
  );
  return (
    <main id="main-content" className="tv-surface tv-surface-light">
      <AgeGateBoundary />
      <LiveChannel
        programme={programme}
        explainer={explainer}
        signedIn={Boolean(viewer)}
        hotspotsSlot={
          hotspotScenes.length > 0 ? <ShopHotspots scenes={hotspotScenes} /> : undefined
        }
      />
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
