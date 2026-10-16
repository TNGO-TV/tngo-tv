import type { Metadata } from "next";
import Link from "next/link";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "The Brands Channel | TNGO TV", description: "Explore verified official brand channels on TNGO TV." };
export default async function BrandsDirectory() {
  const [result] = await Promise.allSettled([getVerifiedFoundingBrandChannels()]);
  const order = ["hardy-rifles", "pof-usa", "archon-firearms", "grayboe-rifle-stocks"];
  const channels = result.status === "fulfilled" ? [...result.value].sort((a,b) => (order.includes(a.slug) ? order.indexOf(a.slug) : 4) - (order.includes(b.slug) ? order.indexOf(b.slug) : 4)) : [];
  return <main className="brandsDirectory"><header><p className="brandSectionEyebrow">THE BRANDS CHANNEL</p><h1>Brands</h1><p>The films, people and ideas behind the names you know.</p></header><section id="brand-search" tabIndex={-1} aria-labelledby="channels-heading"><h2 id="channels-heading">Official channels</h2>{result.status === "rejected" ? <p role="status">Brand channels could not load. <Link href="/brands">Retry directory</Link></p> : channels.length ? <div className="brandsDirectoryRows">{channels.map(channel => <Link key={channel.slug} href={channel.channelPath}><i aria-hidden="true" />{channel.slug === "grayboe-rifle-stocks" ? "Grayboe" : channel.name}</Link>)}</div> : <p role="status">No published brand channels are available.</p>}</section><nav className="brandsDirectoryEntry" aria-label="Brand channel information"><Link href="/brand-channel-guide">Brand channel guide</Link><span aria-hidden="true"> · </span><Link href="/enquire?intent=brand">Discuss a brand channel</Link></nav></main>;
}
