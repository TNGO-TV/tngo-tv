import type { Metadata } from "next";
import Link from "next/link";
import { safeJsonLd } from "../../../lib/domain/safe-json-ld";
import { SHOP_ORIGIN } from "../../../lib/domain/shop-seo";
import { SHOP_COLLECTIONS } from "../../../lib/domain/shop-state-journey";
import { ShopShell } from "../shop-shell";
import { Facts, Photo } from "../../ui/photo-page";
import { StatePickup } from "./state-pickup";
import "../order-delivery.css";
import "../shop-internal.css";

export const metadata: Metadata = {
  title: "How buying works | TNGO Store",
  description:
    "How firearms, optics and gear bought from the TNGO Store reach you, state by state.",
  alternates: { canonical: `${SHOP_ORIGIN}/shop/ffl-guide` },
  robots: { index: true, follow: true },
};

const STEPS = [
  {
    title: "Order online",
    body: "Check out with your TNGO account and pick a licensed dealer near you.",
  },
  {
    title: "We ship to your dealer",
    body: "The firearm goes to the dealer you picked. It never ships to a home address.",
  },
  {
    title: "Pick it up",
    body: "Show your photo ID, fill out Form 4473 and complete the background check. Then take it home.",
  },
] as const;

const BUYER_FAQS = [
  {
    q: "How do I choose a dealer?",
    a: "At checkout, search by ZIP code or shop name and pick a licensed dealer (FFL). The firearm ships to them.",
  },
  {
    q: "Do optics, gear and apparel need a dealer?",
    a: "No. They ship to your address. If you buy a firearm and gear together, only the firearm goes to the dealer.",
  },
  {
    q: "What do I bring to pickup?",
    a: "A government photo ID with your current address, your order confirmation, and a permit if your state requires one. The dealer runs the background check.",
  },
  {
    q: "Do I need a TNGO account?",
    a: "You sign in to check out. The account you use on TNGO TV works in the store, and member prices apply once you are signed in.",
  },
] as const;

export default function ShopFflGuidePage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: BUYER_FAQS.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  return (
    <ShopShell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      <main id="main-content" className="si-page">
        <header className="si-hero">
          <div className="tv-container">
            <nav className="si-breadcrumbs" aria-label="Breadcrumb">
              <Link href="/shop" className="si-breadcrumbLink">
                TNGO Store
              </Link>
              <span aria-hidden="true">/</span>
              <span>How buying works</span>
            </nav>

            <h1 className="si-h1">How buying works</h1>
            <p className="si-lede">
              Optics, gear and apparel ship to your door. Firearms ship to a licensed dealer near
              you, who runs the background check and hands yours over.
            </p>

            <nav className="si-pillNav" aria-label="Browse store collections">
              <Link href="/shop" className="si-pill" data-active="false">
                Store
              </Link>
              {SHOP_COLLECTIONS.map((col) => (
                <Link
                  key={col.slug}
                  href={`/shop/collections/${col.slug}`}
                  className="si-pill"
                  data-active="false"
                >
                  {col.title}
                </Link>
              ))}
              <Link href="/shop/dealers" className="si-pill" data-active="false">
                Find a dealer
              </Link>
            </nav>
          </div>
        </header>

        <section className="si-section" aria-labelledby="buying-steps-heading">
          <div className="tv-container">
            <h2 id="buying-steps-heading" className="si-h1">
              Buying a firearm
            </h2>
            <Facts items={STEPS} numbered />
            <div className="photoActions">
              <Link href="/shop/dealers" className="tv-btn-lime">
                Find a dealer
              </Link>
            </div>
          </div>
        </section>

        <section className="si-section" aria-labelledby="state-pickup-heading">
          <div className="tv-container odPickup">
            <Photo
              photo={{
                name: "pickup-guide",
                alt: "A hunter in camouflage lies behind a scoped rifle below a misty mountain",
              }}
              sizes="(min-width: 900px) 55vw, 100vw"
            />
            <div>
              <h2 id="state-pickup-heading" className="si-h1">
                Pickup in your state
              </h2>
              <StatePickup />
            </div>
          </div>
        </section>

        <section className="si-section" aria-labelledby="ffl-faq-heading">
          <div className="tv-container">
            <h2 id="ffl-faq-heading" className="si-h1">
              Questions
            </h2>
            <div className="si-faqGrid">
              {BUYER_FAQS.map((item) => (
                <article key={item.q} className="si-faqCard">
                  <h3 className="si-faqTitle">{item.q}</h3>
                  <p className="si-faqBody">{item.a}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
      </main>
    </ShopShell>
  );
}
