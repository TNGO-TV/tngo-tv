import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "../../../figma-layouts/visitor-navigation";
import { getVerifiedBrandChannel } from "../../../../lib/server/founding-brand-channels";
import { OfficialMediaLibrary } from "../../../manufacturers/official-media-library";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const channel = await getVerifiedBrandChannel((await params).slug);
  if (!channel) return {};
  return {
    title: `${channel.name} Video Library | TNGO TV`,
    description: `Browse published videos from ${channel.name}, including instructional videos and earlier releases.`,
    alternates: { canonical: `${channel.channelPath}/library` },
  };
}
export default async function BrandVideoLibraryPage({ params }: Props) {
  const channel = await getVerifiedBrandChannel((await params).slug);
  if (!channel) notFound();
  return (
    <main className="watchPage">
      <header className="watchIntro">
        <div>
          <p className="eyebrow">OFFICIAL BRAND CHANNEL</p>
          <h1>{channel.name} video library</h1>
        </div>
        <Link href={channel.channelPath}>Return to channel →</Link>
      </header>
      <OfficialMediaLibrary
        view="library"
        slug={channel.slug}
        brandName={channel.name}
        disclosure={channel.officialChannelDisclosure}
      />
    </main>
  );
}
