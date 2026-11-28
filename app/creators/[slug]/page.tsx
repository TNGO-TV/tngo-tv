import React from "react";
import { FigmaLayoutView, type RouteLayouts } from "../../figma-layouts/figma-layout-view";
import layouts from "../../figma-layouts/data/creators--_slug.json";
import { channelFrameBindings } from "../../channels/channel-frame-bindings";
import { ChannelPlay } from "../../channels/channel-media";
import { BrandFollow } from "../../brands/brand-follow";
import { getCreatorChannelPresentation } from "../../../lib/server/creator-channel-presentation";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedCreatorProfile } from "../../../lib/server/creator-public-profiles";
export const dynamic = "force-dynamic";
const readProfile = React.cache(getPublishedCreatorProfile);
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (slug === "example") return {};
  const profile = await readProfile(slug);
  if (!profile) return {};
  return {
    title: `${profile.name} | Creator | TNGO TV`,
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
export default async function CreatorPage({ params }: Props) {
  const { slug } = await params;
  if (slug === "example") notFound();
  const data = await getCreatorChannelPresentation(slug, readProfile(slug));
  if (!data) notFound();
  const { profile, films, stories, flares } = data;
  const banner = {
    id: "channel-banner",
    title: profile.name,
    image: profile.hero.image,
    href: profile.channelPath,
    width: 2560,
    height: 1440,
  };
  const phoneBanner = { ...banner, image: profile.hero.mobileImage, width: 1080, height: 1920 };
  const frames = layouts as unknown as RouteLayouts;
  // The approved Creator channel frame (55:430 family) with the creator's published media.
  return (
    <FigmaLayoutView
      layouts={frames}
      bindings={channelFrameBindings(frames, {
        name: profile.name,
        logo: profile.mark.image,
        banner,
        phoneBanner,
        films,
        stories,
        flares: flares.map((flare) => ({ ...flare, href: "/watch?tab=flares#watch-flares" })),
        about: profile.description,
        links: [
          ...(profile.websiteUrl ? [{ label: "Website", href: profile.websiteUrl }] : []),
          ...(profile.officialContactUrl
            ? [{ label: "Contact", href: profile.officialContactUrl }]
            : []),
        ],
        follow: <BrandFollow slug={profile.slug} kind="creators" />,
        play: <ChannelPlay item={films[0] || stories[0]} stories={stories} />,
      })}
    />
  );
}
