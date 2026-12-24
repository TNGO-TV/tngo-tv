import React from "react";
import Link from "next/link";
import { Photo } from "../ui/photo-page";
import "./order-delivery.css";

/** Where an order goes: a firearm to a licensed dealer, everything else to the buyer's door. */
export function OrderDelivery() {
  return (
    <section className="odSection" aria-labelledby="order-delivery-heading">
      <div className="tv-container">
        <h2 id="order-delivery-heading">How your order gets to you</h2>
        <div className="odCards">
          <article>
            <Photo
              photo={{
                name: "dealer-order",
                alt: "A scoped rifle in a painted stock rests on a pack in the hills",
                wide: true,
              }}
              sizes="(min-width: 760px) 50vw, 100vw"
            />
            <h3>Firearms go to a dealer near you</h3>
            <p>
              Pick a licensed dealer at checkout and we ship your firearm there. Bring your photo ID
              and complete the background check with the dealer before you take it home.
            </p>
            <Link href="/shop/dealers" className="tv-btn-lime">
              Find a dealer
            </Link>
          </article>
          <article>
            <Photo
              photo={{
                name: "gear-order",
                alt: "A man in a cap, sunglasses and a field jacket",
                wide: true,
              }}
              sizes="(min-width: 760px) 50vw, 100vw"
            />
            <h3>Optics, gear and apparel come to your door</h3>
            <p>
              No dealer and no paperwork. We ship it to the address on your order. If you buy a
              firearm at the same time, only the firearm goes to the dealer.
            </p>
            <Link href="/shop/ffl-guide" className="tv-btn-ghost">
              How buying works
            </Link>
          </article>
        </div>
      </div>
    </section>
  );
}
