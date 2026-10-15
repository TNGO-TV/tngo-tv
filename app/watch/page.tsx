import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { AgeGateBoundary } from "../age-gate";
import { HomeMediaPlayer } from "../home-media-player";
import { OfficialMediaLibrary } from "../manufacturers/official-media-library";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import "../manufacturers/official-media-library.css";
import "./frame.css";

export const metadata: Metadata = {
  title: "Watch Films | TNGO TV",
  description: "Watch official brand films and explore published channels on TNGO TV.",
  alternates: { canonical: "/watch" },
};

export const dynamic = "force-dynamic";

const frameLinks = [
  ["/watch", "Watch"],
  ["/academy", "Academy"],
  ["/news", "News"],
  ["/shop", "Shop"],
] as const;

function FrameNav() {
  return <nav className="frameNav" aria-label="Primary">
    {frameLinks.map(([href, label]) => <Link key={href} href={href} aria-current={href === "/watch" ? "page" : undefined}>{label}</Link>)}
  </nav>;
}

function WatchFrame({ children }: { children: ReactNode }) {
  return <div className="framePage">
    <header className="frameHeader">
      <Link className="frameBrand" href="/" aria-label="TNGO TV home">
        <img className="frameWordmark" src="/branding/tngo-white.png" alt="TNGO" />
        <img className="frameMark" src="/branding/tngo-icon.png" alt="" />
      </Link>
      <details className="frameMenu">
        <summary>Menu</summary>
        <FrameNav />
      </details>
      <FrameNav />
    </header>
    <div className="frameAccent" aria-hidden="true" />
    {children}
    <footer className="frameFoot">
      <p>Built for Freedom. Built for Independence. Built for Shooters.</p>
      <p>© 2026 TNGO TV · 18+</p>
    </footer>
  </div>;
}

export default async function WatchPage({ searchParams }: { searchParams: Promise<{ channel?: string }> }) {
  const { channel } = await searchParams;
  const [result] = await Promise.allSettled([getVerifiedFoundingBrandChannels()]);
  const failed = result.status === "rejected";
  const channels = result.status === "fulfilled" ? result.value : [];
  const selected = channels.find(item => item.slug === channel);
  const openSlots = Math.max(0, 2 - channels.length);
  return <WatchFrame><AgeGateBoundary /><main className="watchPage">
    <p className="frameKicker">WATCH TNGO</p>
    <h1>{selected ? selected.name : "FIND YOUR NEXT FILM."}</h1>
    {selected ? <p className="frameLead"><Link href={selected.channelPath}>Visit official channel ↗</Link></p> : <p className="frameLead">Official films. Independent voices. Built for shooters.</p>}
    <nav className="frameRows" aria-label="Watch sections">
      <Link className="frameRow" href="/watch" aria-current={!channel ? "page" : undefined}><i aria-hidden="true" />All films</Link>
      <Link className="frameRow" href="/watch/short-form"><i aria-hidden="true" />Flares</Link>
      {channels.map(item => <Link className="frameRow" key={item.slug} href={`/watch?channel=${encodeURIComponent(item.slug)}`} aria-current={selected?.slug === item.slug ? "page" : undefined}><i aria-hidden="true" />{item.name}</Link>)}
    </nav>
    {failed && <p className="frameStatus" role="status">Channels could not load. <Link href={channel ? `/watch?channel=${encodeURIComponent(channel)}` : "/watch"}>Retry channels</Link></p>}
    {channel && !selected ? (!failed && <p className="frameStatus">This channel is unavailable. <Link href="/watch">Choose another film</Link></p>) : selected ? <OfficialMediaLibrary view="library" key={selected.slug} slug={selected.slug} brandName={selected.name} disclosure={selected.officialChannelDisclosure} /> : <section className="frameFilms" aria-labelledby="published-films">
      <h2 id="published-films">Published films</h2>
      <div className="frameCards">
        <article className="frameCard">
          <div className="frameArtwork frameArtworkPlayer">
            <HomeMediaPlayer eyebrow="HARDY RIFLES · OFFICIAL CHANNEL" title="Carbon Hunter" source="/hardy/carbon-hunter.mp4" captions="/hardy/carbon-hunter.vtt" poster="/hardy/carbon-hunter-poster.jpg" artwork="/hardy/carbon-hunter-hero.webp" />
            <span className="frameArtworkLabel">Published film · 16:9</span>
          </div>
          <h3>Carbon Hunter</h3>
          <p className="frameMeta">Hardy Rifles · Official film</p>
        </article>
        {channels.map(item => <Link key={item.slug} href={`/watch?channel=${encodeURIComponent(item.slug)}`} className="frameCard"><span className="frameArtwork"><span>Published film · 16:9</span></span><strong>{item.name}</strong><small>Official channel</small></Link>)}
        {Array.from({ length: openSlots }, (_, index) => <article className="frameCard" key={`open-slot-${index}`} aria-label="Published film, 16:9"><span className="frameArtwork"><span>Published film · 16:9</span></span><strong>Published film</strong><small>16:9</small></article>)}
      </div>
    </section>}
  </main></WatchFrame>;
}
