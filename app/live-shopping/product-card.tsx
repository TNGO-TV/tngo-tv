import React from "react";
import type { ChannelFilm, ChannelProduct } from "../../lib/domain/live-shopping";
import { shopMoney } from "../../lib/domain/shop-money";
import Link from "../visitor-navigation";
import { CardRow } from "../ui/card-row";
import { Photo, type PagePhoto } from "../ui/photo-page";
import "./live-shopping.css";

/** A product whose film doesn't open on the whole product has its own photo. */
const PHOTOS: Record<string, PagePhoto | undefined> = {
  "POF-P415-EDGE": { name: "product-p415-edge", alt: "" },
  "POF-RENEGADE-PLUS": { name: "product-renegade-plus", alt: "" },
};

/** The price and the way to the brand, on one line. */
export function ProductOffer({ product }: { product: ChannelProduct }) {
  return (
    <div className="channelOffer">
      <strong>{shopMoney(product.priceMinor, product.currency)}</strong>
      <Link prefetch={false} href={product.href} className="tv-btn-ghost">
        See {product.brand}
      </Link>
    </div>
  );
}

/** The products Zin.Zan follows through their films. Live Shopping and the store both show them. */
export function FilmProducts({ films }: { films: ChannelFilm[] }) {
  const shown = films.flatMap((film) => (film.product ? [{ film, product: film.product }] : []));
  if (shown.length === 0) return null;
  return (
    <section className="photoSection channelSection" aria-labelledby="film-products">
      <div className="tv-container">
        <div className="channelHead">
          <h2 id="film-products">Shop the films with Zin.Zan</h2>
          <p>Pick a product and watch its film.</p>
        </div>
        <CardRow label="Products in the films" columns={3}>
          {shown.map(({ film, product }) => {
            const photo = PHOTOS[product.id];
            return (
              <li key={product.id}>
                <article className="channelProduct">
                  <Link
                    prefetch={false}
                    href={`/watch/films/${encodeURIComponent(film.id)}`}
                    aria-label={`Watch ${product.name}`}
                  >
                    <span className="photoCardMedia">
                      {photo ? (
                        <Photo photo={photo} sizes="(min-width: 900px) 33vw, 100vw" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={film.poster} alt="" width={1920} height={1080} loading="lazy" />
                      )}
                    </span>
                    <h3>{product.name}</h3>
                  </Link>
                  <p>{product.summary}</p>
                  <ProductOffer product={product} />
                </article>
              </li>
            );
          })}
        </CardRow>
      </div>
    </section>
  );
}
