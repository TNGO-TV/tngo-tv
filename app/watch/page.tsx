import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import { HomeMediaPlayer } from "../home-media-player";
import { OfficialMediaLibrary } from "../manufacturers/official-media-library";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import "../manufacturers/official-media-library.css";

export const metadata: Metadata = {
  title: "Watch Films | TNGO TV",
  description: "Watch official brand films and explore published channels on TNGO TV.",
  alternates: { canonical: "/watch" },
};

export const dynamic = "force-dynamic";
export default async function WatchPage({ searchParams }: { searchParams: Promise<{ channel?: string }> }) {
  const { channel } = await searchParams;
  const [result] = await Promise.allSettled([getVerifiedFoundingBrandChannels()]);
  const failed = result.status === "rejected";
  const channels = result.status === "fulfilled" ? result.value : [];
  const selected = channels.find(item => item.slug === channel);
  return <><AgeGateBoundary /><SiteHeader /><main className="watchPage">
    <header className="watchIntro"><div><p className="eyebrow">WATCH TNGO</p><h1>{selected ? selected.name : "FIND YOUR NEXT FILM."}</h1></div>{selected ? <Link href={selected.channelPath}>Visit official channel ↗</Link> : <p>Official films. Independent voices. Built for shooters.</p>}</header>
    <p><Link href="/watch/short-form">Explore short-form videos →</Link></p>
    <nav className="watchChannels" aria-label="Choose a channel"><Link href="/watch" aria-current={!channel ? "page" : undefined}>Featured</Link>{channels.map(item => <Link key={item.slug} href={`/watch?channel=${encodeURIComponent(item.slug)}`} aria-current={selected?.slug === item.slug ? "page" : undefined}>{item.name}</Link>)}</nav>
    {failed && <p role="status">Channels could not load. <Link href={channel ? `/watch?channel=${encodeURIComponent(channel)}` : "/watch"}>Retry channels</Link></p>}
    {channel && !selected ? (!failed && <p>This channel is unavailable. <Link href="/watch">Choose another film</Link></p>) : selected ? <OfficialMediaLibrary view="library" key={selected.slug} slug={selected.slug} brandName={selected.name} disclosure={selected.officialChannelDisclosure} /> : <HomeMediaPlayer eyebrow="HARDY RIFLES · OFFICIAL CHANNEL" title="Carbon Hunter" source="/hardy/carbon-hunter.mp4" captions="/hardy/carbon-hunter.vtt" poster="/hardy/carbon-hunter-poster.jpg" artwork="/hardy/carbon-hunter-hero.webp" />}
    {!channel && channels.length > 0 && <section className="watchBrowse" aria-labelledby="watch-browse-title"><div className="watchBrowseHead"><h2 id="watch-browse-title">EXPLORE THE CHANNELS.</h2><Link href="/manufacturers">All brands →</Link></div><div className="watchChannelCards">{channels.map(item => <Link key={item.slug} href={`/watch?channel=${encodeURIComponent(item.slug)}`} className="watchChannelCard"><img src={item.hero.image} alt="" style={{objectPosition:item.hero.position}}/><span><small>OFFICIAL CHANNEL</small><strong>{item.name}</strong><b>Watch films →</b></span></Link>)}</div></section>}
    <div className="watchReturn"><Link href="/manufacturers">Browse all brands →</Link><Link href="/academy">Find a course →</Link><Link href="/">Back to home</Link></div>
  </main></>;
}
