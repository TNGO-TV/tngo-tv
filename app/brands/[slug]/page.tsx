import React from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../../lib/server/founding-brand-channels";
import { BrandPage } from "../../manufacturers/brand-page";

const findChannel = React.cache(async (slug: string) => {
  if (slug === "proof-research") return undefined;
  const channels = await getVerifiedFoundingBrandChannels();
  return channels.find((candidate) => candidate.slug === slug);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const channel = await findChannel(slug);
  if (!channel) return {};
  return {
    title: `${channel.name} | TNGO TV`,
    alternates: { canonical: channel.channelPath },
    openGraph: { title: `${channel.name} | TNGO TV`, url: channel.channelPath },
    twitter: { card: "summary", title: `${channel.name} | TNGO TV` },
  };
}

export default async function OfficialBrandChannelPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const channel = await findChannel(slug);
  if (!channel) notFound();
  return <BrandPage channel={channel} />;
}
