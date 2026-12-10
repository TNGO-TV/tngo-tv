import React from "react";
import Link from "next/link";
import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { AgeGateBoundary } from "../age-gate";
import { StoreCatalogue } from "./store-catalogue";
import "./storefront.css";

export const metadata = {
  title: "Shop | TNGO TV",
  description: "Official TNGO Store — built for shooters, backed by real media.",
  alternates: { canonical: "/shop" },
};

export const dynamic = "force-dynamic";

export default async function ShopPage() {
  const { products } = await shopCatalogue().catch((error) => {
    if (!(error instanceof Error && error.name === "AbortError"))
      logError("payments.shop.catalogue", error);
    return { products: [] };
  });

  return (
    <div className="storePage">
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface">
        <header className="storeHero">
          <div className="tv-container">
            <div className="storeHeroTop">
              <div className="storeHeroCopy">
                <p className="storeEyebrow">
                  <span className="storeEyebrowDot" aria-hidden="true" />
                  <span>TNGO STORE · BUILT FOR SHOOTERS</span>
                </p>
                <h1 className="storeHeroTitle">Shop without the friction.</h1>
                <p className="storeHeroLede">
                  Gear, apparel, and range equipment backed by real TNGO TV coverage. A welcoming,
                  straightforward buying experience built for lawful gun owners and shooters.
                </p>
              </div>
              <nav className="storeNav" aria-label="Shop">
                <Link href="/shop" className="tv-btn-lime">
                  Catalogue
                </Link>
                <Link href="/shop/cart" className="tv-btn-ghost">
                  Cart
                </Link>
                <Link href="/shop/orders" className="tv-btn-ghost">
                  Orders
                </Link>
              </nav>
            </div>

            <div className="storePillars" aria-label="Why shop with TNGO">
              <div className="storePillar">
                <strong>Backed by real media</strong>
                <span>Watch authentic range tests and verified brand channels before you buy.</span>
              </div>
              <div className="storePillar">
                <strong>Welcoming, simple fulfillment</strong>
                <span>
                  Direct doorstep shipping on gear and smooth, respectful FFL coordination when
                  required.
                </span>
              </div>
              <div className="storePillar">
                <strong>Built for the 2A community</strong>
                <span>
                  Zero auction clutter, zero hidden fees, and straight answers from people who
                  shoot.
                </span>
              </div>
            </div>
            <div className="storeLoyaltyBanner" aria-label="TNGO Member perks and loyalty points">
              <div className="storeLoyaltyCopy">
                <span className="storeLoyaltyTag">MEMBER PERKS &amp; LOYALTY POINTS</span>
                <p>
                  <strong>Open to everyone.</strong> TNGO Members unlock exclusive member discounts
                  and earn <strong>Loyalty Points on every purchase</strong> to redeem on future
                  gear, drops, and kits.
                </p>
              </div>
              <Link href="/sign-up" className="tv-btn-lime">
                Join &amp; Save
              </Link>
            </div>
          </div>
        </header>

        <section className="py-10 lg:py-14">
          <div className="tv-container">
            <section className="storeCollabsCard" aria-label="TNGO Collabs featured collection">
              <div className="storeCollabsCopy">
                <p className="storeEyebrow">
                  <span className="storeEyebrowDot" aria-hidden="true" />
                  <span>FEATURED COLLECTION · TNGO COLLABS</span>
                </p>
                <h2>Limited Cerakote builds, monthly kit boxes &amp; partner drops.</h2>
                <p>
                  Co-branded releases built directly with verified TNGO manufacturers, custom
                  Cerakote studios, and creators. Curated monthly kits and numbered runs — built
                  exclusively for the TNGO community.
                </p>
              </div>
              <div className="storeCollabsHighlights">
                <span>Custom Cerakote Designs</span>
                <span>Monthly Kit Boxes</span>
                <span>Verified Partner Drops</span>
              </div>
            </section>

            <StoreCatalogue products={products} />
          </div>
        </section>
      </main>
    </div>
  );
}
