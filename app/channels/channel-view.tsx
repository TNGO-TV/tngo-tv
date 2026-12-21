import { OutboundLink } from "../outbound-link";
import type { ReactNode } from "react";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
import type { PublicFlare } from "../../lib/server/brand-flares";
import { shopMoney } from "../../lib/domain/shop-money";
import { SHOP_ORIGIN } from "../../lib/domain/shop-seo";
import { ChannelFlares, ChannelRow } from "./channel-media";
import { ChannelLinkIcons } from "./visitor-channel-links";
import "./channel-page.css";
import { Glyph } from "../ui/glyph";

export type ChannelFeaturedProduct = {
  id: string;
  slug: string;
  title: string;
  price_minor: number;
  compare_at_minor?: number | null;
  currency: string;
  member_discount_pct?: number | null;
  loyalty_points_multiplier?: number | null;
  badge?: string | null;
  image: string | null;
  image_alt?: string | null;
};

export type ChannelViewData = {
  slug: string;
  name: string;
  /** What the channel is, shown over its name: "Brand", "Creator" or "Business". */
  kind: string;
  tagline?: string;
  logo?: string;
  /** A brand's full horizontal logo (1800 × 600 artwork), shown whole at a fixed height
   * instead of squeezed into the square mark. */
  wideLogo?: { src: string; srcSet?: string; alt: string };
  banner?: BrandMediaTile;
  /** Retained for type compatibility; mobile now shares the unified widescreen banner. */
  phoneBanner?: BrandMediaTile;
  films: BrandMediaTile[];
  stories: BrandMediaTile[];
  flares: PublicFlare[];
  featuredProducts?: ChannelFeaturedProduct[];
  totalStoreProducts?: number;
  news?: Array<{ href: string; image: string; title: string; label?: string; srcSet?: string }>;
  about?: string;
  links: { label: string; href: string }[];
  follow?: ReactNode;
  play?: ReactNode;
  /** More header actions after Follow, e.g. a brand's Buy Now, Catalogue, Manuals and socials. */
  headerLinks?: ReactNode;
  /** The channel's full video library, linked from a full row. */
  libraryHref?: string;
  /** Replaces the plain link icons, e.g. a brand's Website and Contact buttons. */
  contact?: ReactNode;
};

/** A brand, creator or business channel: unified widescreen banner, flagship identity header,
 * sticky sub-nav, Featured Film Spotlight, 4-Product Shop Shelf (linking to shop.tngo.tv),
 * Films, Stories, Flares, News, and About. Empty rows are left out. */
export function ChannelView({ data }: { data: ChannelViewData }) {
  const banner = data.banner;
  // Strictly cap featured products at 4 to drive high-intent SEO traffic to shop.tngo.tv.
  const featuredProducts = (data.featuredProducts ?? []).slice(0, 4);
  const spotlightFilm = data.films.length > 0 ? data.films[0] : null;
  const remainingFilms = spotlightFilm ? data.films.slice(1) : [];
  const shortIdentityLine =
    data.tagline?.trim() || (data.about ? data.about.split(/\r?\n/)[0].trim().slice(0, 150) : "");

  const navItems = [
    ...(spotlightFilm ? [{ id: "channel-spotlight", label: "Spotlight" }] : []),
    ...(featuredProducts.length
      ? [{ id: "channel-shop", label: `Shop (${featuredProducts.length})` }]
      : []),
    ...(data.films.length ? [{ id: "channel-films", label: `Films (${data.films.length})` }] : []),
    ...(data.stories.length
      ? [{ id: "channel-stories", label: `Stories (${data.stories.length})` }]
      : []),
    ...(data.flares.length
      ? [{ id: "channel-flares", label: `Flares (${data.flares.length})` }]
      : []),
    ...(data.news?.length ? [{ id: "channel-news", label: `News (${data.news.length})` }] : []),
    ...(data.about ? [{ id: "channel-about", label: "About" }] : []),
  ];

  const storeSearchHref = `${SHOP_ORIGIN}/?brand=${encodeURIComponent(data.name)}`;

  return (
    <div className="tv-surface channelView">
      <section className="channelHero">
        {banner ? (
          <picture className="channelBanner channelBanner--wide">
            <img
              src={banner.image}
              srcSet={banner.srcSet}
              sizes="100vw"
              alt=""
              fetchPriority="high"
              decoding="async"
            />
          </picture>
        ) : (
          <div className="channelBanner tv-neutral-box" />
        )}
        <div className="tv-container channelIdentity">
          {data.wideLogo ? (
            <img
              className="channelLogo"
              src={data.wideLogo.src}
              srcSet={data.wideLogo.srcSet}
              sizes="(max-width: 767px) 144px, 216px"
              alt={data.wideLogo.alt}
              width={216}
              height={72}
            />
          ) : data.logo ? (
            <img className="channelMark" src={data.logo} alt="" width={96} height={96} />
          ) : (
            <span className="channelMark tv-neutral-box" />
          )}
          {data.wideLogo ? (
            <div className="channelBrandCopy">
              <h1 className="channelNameHidden">{data.name}</h1>
              {shortIdentityLine ? <p className="channelTagline">{shortIdentityLine}</p> : null}
            </div>
          ) : (
            <div className="channelTitle">
              <p className="tv-eyebrow">{data.kind}</p>
              <h1 className="tv-h1">{data.name}</h1>
              {shortIdentityLine ? <p className="channelTagline">{shortIdentityLine}</p> : null}
            </div>
          )}
          <div
            className={`channelActions${data.wideLogo ? " channelActions--brand" : " tv-actions"}`}
          >
            {data.follow}
            {data.play}
            {data.headerLinks}
          </div>
        </div>

        {navItems.length > 1 ? (
          <nav className="channelSubnavWrap" aria-label={`${data.name} sections`}>
            <div className="tv-container channelSubnav">
              {navItems.map((item) => (
                <a key={item.id} href={`#${item.id}`} className="channelSubnavLink">
                  {item.label}
                </a>
              ))}
              {featuredProducts.length > 0 ? (
                <OutboundLink
                  section="brand_page"
                  href={storeSearchHref}
                  className="channelSubnavCta"
                >
                  Visit {data.name} Store
                </OutboundLink>
              ) : null}
            </div>
          </nav>
        ) : null}
      </section>

      <main className="tv-container channelBody">
        {/* Featured Flagship Film Spotlight */}
        {spotlightFilm ? (
          <section
            id="channel-spotlight"
            className="channelSpotlight"
            aria-label={`Featured release from ${data.name}`}
          >
            <a href={spotlightFilm.href} className="channelSpotlightMedia" data-tv-focus="">
              {spotlightFilm.image ? (
                <img
                  src={spotlightFilm.image}
                  srcSet={spotlightFilm.srcSet}
                  alt={spotlightFilm.title}
                  loading="eager"
                />
              ) : (
                <span
                  className="tv-neutral-box"
                  style={{ display: "block", width: "100%", height: "100%" }}
                />
              )}
              <span className="channelSpotlightPlay" aria-hidden="true">
                <Glyph name="play" />
              </span>
              {spotlightFilm.durationMs ? (
                <span className="channelSpotlightDuration">
                  {`${Math.floor(spotlightFilm.durationMs / 60000)}:${String(Math.floor((spotlightFilm.durationMs % 60000) / 1000)).padStart(2, "0")}`}
                </span>
              ) : null}
            </a>
            <div className="channelSpotlightInfo">
              <p className="channelSpotlightEyebrow">
                FEATURED RELEASE · {data.name.toUpperCase()}
              </p>
              <h2 className="channelSpotlightTitle">{spotlightFilm.title}</h2>
              {spotlightFilm.label && spotlightFilm.label !== data.name ? (
                <p className="channelSpotlightMeta">{spotlightFilm.label}</p>
              ) : null}
              <div className="channelSpotlightActions">
                <a href={spotlightFilm.href} className="tv-btn-lime" data-tv-focus="">
                  Watch Now
                </a>
                {data.libraryHref ? (
                  <a href={data.libraryHref} className="tv-btn-ghost" data-tv-focus="">
                    Full Film Library
                  </a>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}

        {/* Featured Gear Shelf — Strictly 4 Featured Products Max to Drive SEO Clicks to shop.tngo.tv */}
        {featuredProducts.length > 0 ? (
          <section
            id="channel-shop"
            className="channelShopShelf"
            aria-label={`Featured ${data.name} gear on TNGO Store`}
          >
            <header className="channelShopHead">
              <div>
                <p className="channelShopEyebrow">SHOP.TNGO.TV · FEATURED GEAR</p>
                <h2>Featured from {data.name}</h2>
              </div>
              <OutboundLink
                section="brand_page"
                href={storeSearchHref}
                className="channelShopAllBtn"
              >
                {data.totalStoreProducts && data.totalStoreProducts > featuredProducts.length
                  ? `Shop All ${data.totalStoreProducts} Items on shop.tngo.tv`
                  : `Shop Full ${data.name} Range on shop.tngo.tv`}
              </OutboundLink>
            </header>
            <div className="channelShopGrid">
              {featuredProducts.map((product) => {
                const discount = product.member_discount_pct ?? 10;
                const memberMinor = Math.max(
                  1,
                  Math.round((product.price_minor * (100 - discount)) / 100),
                );
                const pts = Math.floor(
                  (product.price_minor / 100) * (product.loyalty_points_multiplier ?? 10),
                );
                const productHref = `${SHOP_ORIGIN}/shop/${encodeURIComponent(product.slug)}`;
                return (
                  <OutboundLink
                    section="brand_page"
                    key={product.id}
                    href={productHref}
                    className="channelShopCard"
                    data-tv-focus=""
                  >
                    <div className="channelShopCardMedia">
                      {product.image ? (
                        <img
                          src={product.image}
                          alt={product.image_alt || product.title}
                          loading="lazy"
                        />
                      ) : null}
                      {product.badge ? (
                        <span className="channelShopBadge">{product.badge}</span>
                      ) : null}
                    </div>
                    <div className="channelShopCardBody">
                      <h3>{product.title}</h3>
                      <div className="channelShopPriceRow">
                        <span className="channelShopPrice">
                          {shopMoney(product.price_minor, product.currency)}
                        </span>
                        <span className="channelShopPts">+{pts} pts</span>
                      </div>
                      <p className="channelShopMember">
                        Member <strong>{shopMoney(memberMinor, product.currency)}</strong>
                      </p>
                    </div>
                  </OutboundLink>
                );
              })}
            </div>
          </section>
        ) : null}

        {data.news?.length ? (
          <section id="channel-news" className="channelRow channelRow--news" aria-label="News">
            <header>
              <h2>News</h2>
            </header>
            <div className="channelTrack">
              {data.news.map((item) => (
                <a className="channelTile" href={item.href} key={item.href} data-tv-focus="">
                  {item.image ? (
                    <img src={item.image} srcSet={item.srcSet} alt="" loading="lazy" />
                  ) : (
                    <span className="channelTileMedia tv-neutral-box" />
                  )}
                  <h3>{item.title}</h3>
                  {item.label ? <p>{item.label}</p> : null}
                </a>
              ))}
            </div>
          </section>
        ) : null}

        {remainingFilms.length > 0 ? (
          <div id="channel-films">
            <ChannelRow
              title="More Films"
              kind="film"
              items={remainingFilms}
              slug={data.slug}
              more={data.libraryHref}
            />
          </div>
        ) : null}

        {data.stories.length > 0 ? (
          <div id="channel-stories">
            <ChannelRow title="Stories" kind="story" items={data.stories} slug={data.slug} />
          </div>
        ) : null}

        {data.flares.length > 0 ? (
          <div id="channel-flares">
            <ChannelFlares items={data.flares} slug={data.slug} name={data.name} />
          </div>
        ) : null}

        {!spotlightFilm &&
        !featuredProducts.length &&
        !data.news?.length &&
        !data.stories.length &&
        !data.flares.length ? (
          <p className="tv-muted">{data.name} has not published anything yet.</p>
        ) : null}

        {data.about || data.links.length ? (
          <section id="channel-about" className="channelAbout" aria-label={`About ${data.name}`}>
            <h2>About {data.name}</h2>
            {data.about ? <p>{data.about}</p> : null}
            {data.contact ??
              (data.links.length ? (
                <ChannelLinkIcons
                  links={data.links}
                  owner={data.name}
                  slug={data.slug}
                  brand={data.kind === "Brand"}
                />
              ) : null)}
          </section>
        ) : null}
      </main>
    </div>
  );
}
