import React from "react";
import Link from "next/link";
import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { AgeGateBoundary } from "../age-gate";
import { shopMoney } from "../../lib/domain/shop-money";

export const metadata = {
  title: "Shop | TNGO TV",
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
    <div className="min-h-screen bg-tv-ink text-white">
      <AgeGateBoundary />
      <main id="main-content" className="tv-surface">
        <section className="py-10 lg:py-14">
          <div className="tv-container">
            <header className="flex flex-wrap items-end justify-between gap-6 border-b border-tv-line pb-6">
              <div>
                <div className="tv-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-tv-lime">
                  <span className="h-2 w-2 rounded-full bg-tv-lime" aria-hidden="true" />
                  <span>OFFICIAL TNGO MERCHANDISE</span>
                </div>
                <h1 className="mt-2 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
                  Shop
                </h1>
              </div>
              <nav className="flex flex-wrap items-center gap-2" aria-label="Shop">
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
            </header>

            {products.length > 0 ? (
              <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {products.map((product) => (
                  <Link
                    key={product.id}
                    href={`/shop/${encodeURIComponent(product.slug)}`}
                    className="group flex flex-col border border-tv-line bg-tv-panel transition-colors hover:border-tv-lime"
                  >
                    <div className="aspect-[4/5] w-full overflow-hidden border-b border-tv-line bg-tv-ink">
                      {product.image ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={product.image}
                          alt={product.title}
                          loading="lazy"
                          className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      ) : null}
                    </div>
                    <div className="flex flex-1 flex-col justify-between gap-2 p-4">
                      <h2 className="text-base font-bold leading-snug text-white group-hover:text-tv-lime">
                        {product.title}
                      </h2>
                      <p className="tv-mono text-sm font-semibold text-tv-lime">
                        {shopMoney(product.price_minor, product.currency)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
                {[0, 1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="border border-tv-line bg-tv-panel aspect-[4/5] w-full"
                    aria-hidden="true"
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
