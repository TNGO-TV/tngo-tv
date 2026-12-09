import type { ReactNode } from "react";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
import type { PublicFlare } from "../../lib/server/brand-flares";
import { ChannelFlares, ChannelRow } from "./channel-media";
import { ChannelLinkIcons } from "./visitor-channel-links";
import "./channel-page.css";

export type ChannelViewData = {
  slug: string;
  name: string;
  /** What the channel is, shown over its name: "Brand", "Creator" or "Business". */
  kind: string;
  logo?: string;
  /** A brand's full horizontal logo (1800 × 600 artwork), shown whole at a fixed height
   * instead of squeezed into the square mark. */
  wideLogo?: { src: string; srcSet?: string; alt: string };
  banner?: BrandMediaTile;
  /** Portrait banner for phones. */
  phoneBanner?: BrandMediaTile;
  films: BrandMediaTile[];
  stories: BrandMediaTile[];
  flares: PublicFlare[];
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

/** A brand, creator or business channel: banner, identity with Follow and Play, the News,
 * Films, Stories and Flares rows, About and the channel's links. Empty rows are left out. */
export function ChannelView({ data }: { data: ChannelViewData }) {
  const banner = data.banner;
  const phone = data.phoneBanner;
  return (
    <div className="tv-surface channelView">
      <section className="channelHero">
        {banner ? (
          <picture
            className={`channelBanner${phone && phone.image !== banner.image ? "" : " channelBanner--wide"}`}
          >
            {phone && phone.image !== banner.image ? (
              <source media="(max-width: 767px)" srcSet={phone.image} />
            ) : null}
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
            // The whole logo already names the channel; the name stays for screen readers and search.
            <h1 className="channelNameHidden">{data.name}</h1>
          ) : (
            <div className="channelTitle">
              <p className="tv-eyebrow">{data.kind}</p>
              <h1 className="tv-h1">{data.name}</h1>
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
      </section>
      <main className="tv-container channelBody">
        {data.news?.length ? (
          <section className="channelRow channelRow--news" aria-label="News">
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
        <ChannelRow
          title="Films"
          kind="film"
          items={data.films}
          slug={data.slug}
          more={data.libraryHref}
        />
        <ChannelRow
          title="Stories"
          kind="story"
          items={data.stories}
          slug={data.slug}
          more={data.libraryHref}
        />
        <ChannelFlares items={data.flares} slug={data.slug} name={data.name} />
        {!data.films.length && !data.stories.length && !data.flares.length ? (
          <p className="tv-empty">{data.name} has not published anything yet.</p>
        ) : null}
        <section className="channelAbout tv-panel" aria-label={`About ${data.name}`}>
          <h2>About {data.name}</h2>
          {data.about ? <p>{data.about}</p> : null}
          {data.contact ??
            (data.links.length ? <ChannelLinkIcons links={data.links} owner={data.name} /> : null)}
        </section>
      </main>
    </div>
  );
}
