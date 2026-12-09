import React from "react";
import Link from "next/link";
import { logError } from "../../lib/server/log";
import { shopCatalogue } from "../../lib/server/shop";
import { AgeGateBoundary } from "../age-gate";
import { shopMoney } from "../../lib/domain/shop-money";
import "./shop-redesign.css";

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
    <div className="min-h-screen bg-[#0B0C0E] text-white">
      <AgeGateBoundary />
      <main id="main-content" className="tngo-shop-r1">
        <section className="py-10 lg:py-14">
          <div className="sh-container">
            <header className="flex flex-wrap items-end justify-between gap-6 border-b border-[#262A30] pb-6">
              <div>
                <div className="sh-mono flex items-center gap-2 text-xs font-semibold tracking-wider text-[#C8E600]">
                  <span className="h-2 w-2 rounded-full bg-[#C8E600]" aria-hidden="true" />
                  <span>OFFICIAL TNGO MERCHANDISE</span>
                </div>
                <h1 className="mt-2 text-4xl font-bold leading-[1.05] tracking-[-0.03em] text-white sm:text-5xl">
                  Shop
                </h1>
              </div>
              <nav className="flex flex-wrap items-center gap-2" aria-label="Shop">
                <Link href="/shop" className="sh-btn-lime">
                  Catalogue
                </Link>
                <Link href="/shop/cart" className="sh-btn-ghost">
                  Cart
                </Link>
                <Link href="/shop/orders" className="sh-btn-ghost">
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
                    className="group flex flex-col border border-[#262A30] bg-[#141619] transition-colors hover:border-[#C8E600]"
                  >
                    <div className="aspect-[4/5] w-full overflow-hidden border-b border-[#262A30] bg-[#0B0C0E]">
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
                      <h2 className="text-base font-bold leading-snug text-white group-hover:text-[#C8E600]">
                        {product.title}
                      </h2>
                      <p className="sh-mono text-sm font-semibold text-[#C8E600]">
                        {shopMoney(product.price_minor, product.currency)}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <div className="mt-8 border border-[#262A30] bg-[#141619] p-8">
                <h2 className="text-lg font-bold text-white">No merchandise yet</h2>
                <p className="mt-2 text-sm text-[#9CA3AF]">
                  TNGO gear will be listed here once it goes on sale.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
