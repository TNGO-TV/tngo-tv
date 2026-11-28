import type { ReactNode } from "react";
import type { BrandMediaTile } from "../../lib/domain/brand-presentation";
import { ChannelPlay, ChannelRow, ChannelFlares } from "./channel-media";
import type { PublicFlare } from "../../lib/server/brand-flares";
import { BrandFollow } from "../brands/brand-follow";
import "./channel-page.css";
export type ChannelPageProps = {
  slug: string;
  name: string;
  logo?: string;
  logoSrcSet?: string;
  banner?: BrandMediaTile;
  phoneBanner?: BrandMediaTile;
  playItem?: BrandMediaTile;
  films: BrandMediaTile[];
  stories: BrandMediaTile[];
  flares: PublicFlare[];
  about?: string;
  links: { label: string; href: string }[];
  kind?: "brand" | "creator" | "academy" | "business";
  actions?: ReactNode;
};

/** Neutral Figma-style tiles for empty brand rows (layout walk). No titles or invented media. */
const BRAND_PLACEHOLDER_TILES = { film: 4, story: 6, flare: 5 } as const;
function ChannelRowPlaceholders({
  title,
  kind,
  slug,
  count,
}: {
  title: string;
  kind: "film" | "story" | "flare";
  slug: string;
  count: number;
}) {
  return (
    <section
      className={`channelRow channelRow--${kind}`}
      id={`${slug}-${kind}s`}
      aria-label={title}
      data-row-placeholders="true"
    >
      <header>
        <h2>{title}</h2>
      </header>
      <div className="channelTrack">
        {Array.from({ length: count }, (_, index) => (
          <div className="channelTile channelTile--placeholder" key={`placeholder-${index}`}>
            <div className="channelTileMedia" data-placeholder-kind={kind}></div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Shared Foundations ChannelPage. Data adapters choose the content; layout is never copied. */
export function ChannelPage({
  slug,
  name,
  logo,
  logoSrcSet,
  banner,
  phoneBanner,
  playItem,
  films,
  stories,
  flares,
  about,
  links,
  kind = "brand",
  actions,
}: ChannelPageProps) {
  return (
    <main className="channelPage" data-channel={slug}>
      {banner && (
        <link
          rel="preload"
          as="image"
          href={banner.image}
          imageSrcSet={banner.srcSet}
          imageSizes="100vw"
          media="(min-width:768px)"
          fetchPriority="high"
        />
      )}
      {phoneBanner && (
        <link
          rel="preload"
          as="image"
          href={phoneBanner.image}
          imageSrcSet={phoneBanner.srcSet}
          imageSizes="100vw"
          media="(max-width:767px)"
          fetchPriority="high"
        />
      )}
      {logo && (!banner || !phoneBanner) && (
        <link
          rel="preload"
          as="image"
          href={logo}
          imageSrcSet={logoSrcSet}
          imageSizes="(max-width:767px) 120px, 240px"
          media={
            !banner && !phoneBanner ? undefined : banner ? "(max-width:767px)" : "(min-width:768px)"
          }
        />
      )}
      <section
        className={`channelBanner ${phoneBanner ? "hasPortrait" : "hasLogoOnly"}`}
        aria-labelledby="channel-name"
      >
        {!banner && !phoneBanner && !logo && (
          <div className="channelBannerPicture" data-placeholder-kind="banner"></div>
        )}
        {(banner || phoneBanner || logo) && (
          <picture className="channelBannerPicture">
            {phoneBanner && (
              <source
                media="(max-width:767px)"
                srcSet={phoneBanner.srcSet || phoneBanner.image}
                sizes="100vw"
              />
            )}
            {banner && (
              <source
                media="(min-width:768px)"
                srcSet={banner.srcSet || banner.image}
                sizes="100vw"
              />
            )}
            <img
              className={`channelBannerImage ${!banner ? "desktopLogo" : ""} ${!phoneBanner ? "phoneLogo" : ""} ${!logo ? "withoutLogo" : ""}`}
              src={logo}
              srcSet={logoSrcSet}
              sizes="(max-width:767px) 120px, 240px"
              alt=""
              width="2560"
              height="1440"
              loading="eager"
            />
          </picture>
        )}
        <div className="channelIdentity">
          <div className="channelIdentityName">
            {logo ? (
              <picture>
                {logoSrcSet && <source srcSet={logoSrcSet} sizes="(max-width:767px) 48px, 72px" />}
                <img
                  className="channelMark"
                  src={logo}
                  srcSet={logoSrcSet ?? `${logo} 1x`}
                  loading="eager"
                  sizes="(max-width:767px) 48px, 72px"
                  alt=""
                  width="72"
                  height="72"
                />
              </picture>
            ) : (
              <span className="channelMark" data-placeholder-kind="mark"></span>
            )}
            <h1 id="channel-name">{name}</h1>
          </div>
          <div className="channelActions">
            {actions || (
              <>
                {kind === "brand" && <BrandFollow slug={slug} />}
                {(films.length > 0 || stories.length > 0) && (
                  <ChannelPlay item={playItem || films[0] || stories[0]} stories={stories} />
                )}
              </>
            )}
          </div>
        </div>
      </section>
      <div className="channelContent">
        {films.length > 0 ? (
          <ChannelRow
            title={kind === "academy" ? "Courses" : "Films"}
            kind="film"
            items={films}
            slug={slug}
          />
        ) : kind !== "academy" ? (
          <ChannelRowPlaceholders
            title="Films"
            kind="film"
            slug={slug}
            count={BRAND_PLACEHOLDER_TILES.film}
          />
        ) : null}
        {stories.length > 0 ? (
          <ChannelRow title="Stories" kind="story" items={stories} slug={slug} />
        ) : kind !== "academy" ? (
          <ChannelRowPlaceholders
            title="Stories"
            kind="story"
            slug={slug}
            count={BRAND_PLACEHOLDER_TILES.story}
          />
        ) : null}
        {flares.length > 0 ? (
          <ChannelFlares items={flares} slug={slug} name={name} />
        ) : kind !== "academy" ? (
          <ChannelRowPlaceholders
            title="Flares"
            kind="flare"
            slug={slug}
            count={BRAND_PLACEHOLDER_TILES.flare}
          />
        ) : null}
        <section className="channelAbout" aria-labelledby="channel-about">
          <h2 id="channel-about">About</h2>
          {about ? (
            <p>{about}</p>
          ) : (
            <p className="edTextPlaceholder" data-placeholder="text">
              Text
            </p>
          )}
        </section>
        {links.length === 0 && (
          <section className="channelLinks" aria-labelledby="channel-links">
            <h2 id="channel-links">Links &amp; contact</h2>
            <div>
              <span className="edTextPlaceholder" data-placeholder="text">
                Link
              </span>
            </div>
          </section>
        )}
        {links.length > 0 && (
          <section className="channelLinks" aria-labelledby="channel-links">
            <h2 id="channel-links">Links &amp; contact</h2>
            <div>
              {links.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  rel={link.href.startsWith("https:") ? "noopener noreferrer" : undefined}
                  data-tv-focus=""
                >
                  {link.label}
                </a>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
