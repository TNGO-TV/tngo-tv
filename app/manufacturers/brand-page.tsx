import { BrandContactAction } from "../brands/brand-contact-action";
import { listNewsArticles } from "../../lib/server/news";
import { homeNewsStory } from "../../lib/server/home-news";
import { listFeaturedBrandProducts } from "../../lib/server/shop";
import { SHOP_ORIGIN } from "../../lib/domain/shop-seo";
import { safeJsonLd } from "../../lib/domain/safe-json-ld";
import { ChannelView } from "../channels/channel-view";
import { BrandHeaderLinks } from "../brands/brand-header-links";
import { BrandFollow } from "../brands/visitor-brand-follow";
import { getBrandPresentation } from "../../lib/server/brand-presentation";
import { optimizedBrandLogo } from "../../lib/domain/brand-presentation";
import type { VerifiedFoundingBrandChannel } from "../../lib/server/founding-brand-channels";

export function brandDisplayName(channel: VerifiedFoundingBrandChannel) {
  return channel.name;
}

/** A verified brand's channel: unified banner, flagship spotlight, 4 featured store products,
 * films, stories, flares, news, About, contact, and Brand JSON-LD. */
export async function BrandPage({ channel }: { channel: VerifiedFoundingBrandChannel }) {
  const name = brandDisplayName(channel);
  const [data, articles, storeShowcase] = await Promise.all([
    getBrandPresentation(channel),
    listNewsArticles({ brandSlug: channel.slug, limit: 4 }),
    listFeaturedBrandProducts(name, 4).catch(() => ({ products: [], totalCount: 0 })),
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

  const brandJsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Brand",
        "@id": `https://tngo.tv${channel.channelPath}#brand`,
        name,
        url: `https://tngo.tv${channel.channelPath}`,
        ...(channel.websiteUrl ? { sameAs: [channel.websiteUrl] } : {}),
        ...(data.about ? { description: data.about.slice(0, 300) } : {}),
      },
      {
        "@type": "Organization",
        "@id": `https://tngo.tv${channel.channelPath}#organization`,
        name,
        ...(channel.websiteUrl ? { url: channel.websiteUrl, sameAs: [channel.websiteUrl] } : {}),
        brand: { "@id": `https://tngo.tv${channel.channelPath}#brand` },
      },
      ...(storeShowcase.products.length
        ? [
            {
              "@type": "ItemList",
              name: `Featured ${name} Gear on TNGO Store`,
              numberOfItems: storeShowcase.products.length,
              itemListElement: storeShowcase.products.map((item, idx) => ({
                "@type": "ListItem",
                position: idx + 1,
                name: item.title,
                url: `${SHOP_ORIGIN}/shop/${encodeURIComponent(item.slug)}`,
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(brandJsonLd) }}
      />
      <ChannelView
        data={{
          slug: channel.slug,
          name,
          kind: "Brand",
          wideLogo,
          banner: hero ?? data.banner,
          films: data.films.map(label),
          stories: data.stories.map(label),
          flares: data.flares,
          featuredProducts: storeShowcase.products,
          totalStoreProducts: storeShowcase.totalCount,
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
              slug={channel.slug}
            />
          ),
          contact: links.length ? (
            <div className="tv-actions">
              <BrandContactAction
                action="Website"
                links={links}
                owner={name}
                slug={channel.slug}
                panelId="brand-website"
              />
              <BrandContactAction
                action="Contact"
                links={links}
                owner={name}
                slug={channel.slug}
                panelId="brand-contact"
              />
            </div>
          ) : undefined,
        }}
      />
    </>
  );
}
