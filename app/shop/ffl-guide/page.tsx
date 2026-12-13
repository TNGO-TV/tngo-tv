import type { Metadata } from "next";
import Link from "next/link";
import { safeJsonLd } from "../../../lib/domain/safe-json-ld";
import { SHOP_ORIGIN } from "../../../lib/domain/shop-seo";
import { SHOP_COLLECTIONS } from "../../../lib/domain/shop-state-journey";
import { ShopShell } from "../shop-shell";
import { BuyerJourney } from "../buyer-journey";
import "../shop-internal.css";

export const metadata: Metadata = {
  title: "How Buying & FFL Delivery Works | TNGO Store",
  description:
    "See your exact US state-by-state delivery journey on shop.tngo.tv. Welcoming local FFL coordination for firearms and direct-to-door shipping for optics, gear, and TNGO Collabs.",
  alternates: { canonical: `${SHOP_ORIGIN}/shop/ffl-guide` },
  robots: { index: true, follow: true },
};

const BUYER_FAQS = [
  {
    q: "How do I choose my local FFL dealer?",
    a: "During checkout for any firearm, simply search by ZIP code or shop name to pick your preferred local licensed dealer. We handle verifying their FFL paperwork on file so you never have to chase faxes or emails.",
  },
  {
    q: "Do optics, gear, apparel, or TNGO Collab kits need an FFL?",
    a: "Not at all. Optics, accessories, apparel, and non-regulated range kits ship straight to your front door. If your cart has both a firearm and accessories, we keep it simple and dispatch your gear directly to you.",
  },
  {
    q: "What should I bring when picking up at my local FFL?",
    a: "Just bring your valid government-issued photo ID showing your current address, your TNGO order confirmation, and any state permit if your state uses one. Your dealer walks you through the standard 5-minute counter check.",
  },
  {
    q: "How do TNGO Member savings and Loyalty Points work?",
    a: "Your TNGO.TV sign-in carries seamlessly over to shop.tngo.tv. Signed-in members see automatic member pricing and earn Loyalty Points on every order to put toward future drops, optics, and TNGO Collabs.",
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
              <span>How Buying &amp; FFL Delivery Works</span>
            </nav>

            <p className="si-eyebrow">WELCOMING · TRANSPARENT · TRACKED END TO END</p>
            <h1 className="si-h1">Buying Online Should Feel Effortless.</h1>
            <p className="si-lede">
              Whether it is your first rifle or your twentieth custom build, we designed checkout
              and delivery to be warm, clear, and trackable from the second you order to the moment
              you hit the range.
            </p>

            <nav className="si-pillNav" aria-label="Browse store collections">
              <Link href="/shop" className="si-pill" data-active="false">
                Back to Store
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
              <Link href="/shop/configurator" className="si-pill" data-active="false">
                Rifle Configurator
              </Link>
              <Link href="/shop/dealers" className="si-pill" data-active="false">
                Dealer Map
              </Link>
            </nav>
          </div>
        </header>

        <BuyerJourney defaultState="TX" showGuideLink={false} />

        <section className="si-section" aria-labelledby="ffl-faq-heading">
          <div className="tv-container">
            <p className="si-eyebrow">QUICK ANSWERS</p>
            <h2 id="ffl-faq-heading" className="si-h1">
              Everything You Need to Know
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
