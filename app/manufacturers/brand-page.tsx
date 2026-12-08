import { BrandContactAction } from "../brands/brand-contact-action";
import { listNewsArticles } from "../../lib/server/news";
import { homeNewsStory } from "../../lib/server/home-news";
import { ChannelView } from "../channels/channel-view";
import { BrandHeaderLinks } from "../brands/brand-header-links";
import { BrandFollow } from "../brands/visitor-brand-follow";
import { getBrandPresentation } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";

export function brandDisplayName(channel: VerifiedFoundingBrandChannel) {
  return channel.name;
}

/** A verified brand's channel: its banner, films, stories, flares, news, About and contact. */
export async function BrandPage({ channel }: { channel: VerifiedFoundingBrandChannel }) {
  const name = brandDisplayName(channel);
  const [data, articles] = await Promise.all([
    getBrandPresentation(channel),
    listNewsArticles({ brandSlug: channel.slug, limit: 4 }),
  ]);
  // The header shows the brand's whole logo in its own shape, never a square crop of it.
  const wideLogo = channel.logo.hero
    ? { ...optimizedBrandLogo(channel.logo.hero), alt: channel.logo.alt || `${name} logo` }
    : undefined;
  const links = [
    ...(channel.websiteUrl ? [{ label: "Website", href: channel.websiteUrl }] : []),
    ...(channel.contact.officialUrl
      ? [{ label: "Contact", href: channel.contact.officialUrl }]
      : []),
  ];
  const hero = channel.hero.image
    ? {
        id: "channel-banner",
        title: name,
        image: channel.hero.image,
        href: channel.channelPath,
        width: 1920,
        height: 1080,
      }
    : undefined;
  const label = (tile: (typeof data.films)[number]) => ({ ...tile, label: tile.label ?? name });
  const news = articles.map((article) => {
    const story = homeNewsStory(article);
    return {
      href: story.href,
      title: story.headline,
      image: story.image ?? "",
      srcSet: story.srcSet,
      label: story.date,
    };
  });
  return (
    <ChannelView
      data={{
        slug: channel.slug,
        name,
        kind: "Brand",
        wideLogo,
        banner: hero ?? data.banner,
        phoneBanner:
          hero && channel.hero.mobileImage
            ? { ...hero, image: channel.hero.mobileImage, width: 780, height: 1387 }
            : data.phoneBanner,
        films: data.films.map(label),
        stories: data.stories.map(label),
        flares: data.flares,
        news,
        about: data.about,
        links,
        libraryHref: `${channel.channelPath}/library`,
        follow: <BrandFollow slug={channel.slug} name={name} />,
        headerLinks: (
          <BrandHeaderLinks
            shop={channel.shopLinks ?? []}
            social={(channel.socialLinks ?? []).map((link) => ({
              label: link.label,
              href: link.profileUrl,
            }))}
            owner={name}
          />
        ),
        contact: links.length ? (
          <div className="tv-actions">
            <BrandContactAction
              action="Website"
              links={links}
              owner={name}
              panelId="brand-website"
            />
            <BrandContactAction
              action="Contact"
              links={links}
              owner={name}
              panelId="brand-contact"
            />
          </div>
        ) : undefined,
      }}
    />
  );
}
