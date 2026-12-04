import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/businesses--_slug.json";
import { channelFrameBindings } from "../../channels/channel-frame-bindings";
import { ChannelPlay } from "../../channels/channel-media";
import { BrandFollow } from "../../brands/brand-follow";
import { getBusinessChannelFilms } from "../../../lib/server/public-business-film";
import { listPublicFlares } from "../../../lib/server/brand-flares";
import { exactMediaShape } from "../../../lib/domain/brand-presentation";
import { GET as socialLinks } from "../../api/v1/channels/[slug]/social-links/route";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedBusinessProfile } from "../../../lib/server/business-public-profiles";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const profile = await getPublishedBusinessProfile((await params).slug);
  if (!profile) return {};
  return {
    title: profile.name + " | Business | TNGO TV",
    description: profile.description,
    alternates: { canonical: profile.channelPath },
    openGraph: {
      title: profile.name,
      description: profile.description,
      url: profile.channelPath,
      images: [{ url: profile.hero.image, alt: profile.hero.alt }],
    },
  };
}

export default async function BusinessPage({ params }: Props) {
  const slug = (await params).slug;
  const profile = await getPublishedBusinessProfile(slug);
  if (!profile) notFound();
  const [media, flares, socialResponse] = await Promise.all([
    getBusinessChannelFilms(slug),
    listPublicFlares(slug),
    socialLinks(new Request("https://tngo.local/social-links"), {
      params: Promise.resolve({ slug }),
    }),
  ]);
  const social = socialResponse.ok
    ? ((await socialResponse.json()) as { links: { label: string; profileUrl: string }[] }).links
    : [];
  const links = [
    ...(profile.websiteUrl ? [{ label: "Website", href: profile.websiteUrl }] : []),
    ...(profile.officialContactUrl ? [{ label: "Contact", href: profile.officialContactUrl }] : []),
    ...social.map((item) => ({ label: item.label, href: item.profileUrl })),
  ];
  const banner = {
    id: "business-banner",
    title: profile.name,
    image: profile.hero.image,
    href: profile.channelPath,
    width: 2560,
    height: 1440,
  };
  const frames = layouts as unknown as RouteLayouts;
  // The approved Business channel frame with the business's published media.
  return (
    <FigmaLayoutView
      layouts={frames}
      bindings={channelFrameBindings(frames, {
        name: profile.name,
        logo: profile.mark.image,
        banner,
        phoneBanner: { ...banner, image: profile.hero.mobileImage, width: 1080, height: 1920 },
        films: media.films,
        stories: media.stories,
        flares: flares
          .filter((item) => exactMediaShape(item.width, item.height, "flare"))
          .map((flare) => ({ ...flare, href: "/watch?tab=flares#watch-flares" })),
        about: profile.description,
        links,
        follow: <BrandFollow slug={slug} kind="businesses" />,
        play: <ChannelPlay item={media.films[0] || media.stories[0]} stories={media.stories} />,
      })}
    />
  );
}
