import { notFound } from "next/navigation";
import { getVerifiedFoundingBrandChannels } from "../../../lib/server/founding-brand-channels";
import { BrandPageTemplate } from "../brand-page-template";
export { generateMetadata } from "../../manufacturers/[slug]/page";
export const dynamic = "force-dynamic";
export default async function BrandPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const channel = (await getVerifiedFoundingBrandChannels()).find(channel => channel.slug === slug);
  if (!channel) notFound();
  return <BrandPageTemplate channel={channel} />;
}
