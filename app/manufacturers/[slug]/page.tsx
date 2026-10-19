import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../../lib/server/founding-brand-channels";
import { BrandPage } from "../brand-page";

export const dynamic = "force-dynamic";

async function findChannel(slug: string) {
  const channels = await getVerifiedFoundingBrandChannels();
  return channels.find((candidate) => candidate.slug === slug);
}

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
  return <BrandPage slug={channel.slug} name={channel.name} shopUrl={channel.websiteUrl || new URL(channel.contact.officialUrl).origin} />;
}
