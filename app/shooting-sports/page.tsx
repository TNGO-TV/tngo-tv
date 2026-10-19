/* eslint-disable @next/next/no-html-link-for-pages -- Full document navigation avoids the observed vinext client transition failure into Studio. */
import type { Metadata } from "next";
import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import "../destination-visual.css";
import "./shooting-sports.css";

export const metadata: Metadata = {
  alternates: { canonical: "/shooting-sports" },
  title: "Shooting Sports | TNGO TV",
  description: "Shooting Sports on TNGO TV.",
};

export default function ShootingSportsPage() {
  return <><AgeGateBoundary /><SiteHeader /><main className="destinationPage sportsDestination visualDestination">
    <section className="sportsPhotoHero"><div className="sportsHeroCopy"><p className="eyebrow">TNGO SHOOTING SPORTS</p><h1>BEYOND<br />THE <em>SCORE.</em></h1><div className="destinationActions"><a className="primary" href="#programming">Explore</a><a className="ghost" href="#contribute">Contribute</a></div></div><figure><img src="/editorial/ipsc-rifle-world-shoot-2017.jpg" alt="An Open division competitor at the 2017 IPSC Rifle World Shoot in Russia" width="1200" height="800" fetchPriority="high" /></figure></section>
    <nav className="destinationNav" aria-label="Shooting Sports page"><a href="#programming">The channel</a><a href="#contribute">Competitors & clubs</a><a href="#partners">For brands</a><a href="/academy">Academy</a></nav>
    <section className="destinationSection sportsProgramming" id="programming"><div><h2>THE WHOLE<br />STORY.</h2></div><div className="programmingList"><article><span>01</span><div><h3>Competition.</h3></div></article><article><span>02</span><div><h3>People.</h3></div></article><article><span>03</span><div><h3>Perspective.</h3></div></article></div></section>
    <section className="destinationSection destinationLight" id="contribute"><div className="destinationSectionHead"><div><p className="eyebrow">COMPETITORS · CLUBS · ORGANISERS</p><h2>YOUR PART<br />OF THE STORY.</h2></div></div><div className="contributionRows"><article><span className="destinationNumber">01 / EVENTS</span><div><h3>Bring us to your match.</h3></div><a href="mailto:hello@tngotv.com?subject=Shooting%20Sports%20event%20enquiry">Email us ↗</a></article><article><span className="destinationNumber">02 / STORIES</span><div><h3>Put someone in the picture.</h3></div><a href="mailto:creators@tngotv.com?subject=Shooting%20Sports%20story%20pitch">Pitch ↗</a></article><article><span className="destinationNumber">03 / FILMS</span><div><h3>Show us your film.</h3></div><a href="/creators">Creators ↗</a></article></div></section>
    <section className="sportsBrandFeature" id="partners"><figure><img src="/brands/grayboe/media/grayboe-phoenix-2-mountains.webp" alt="Grayboe Phoenix 2 rifle stock pictured on a rifle and tripod in the mountains" width="1080" height="813" loading="lazy" /></figure><div><p className="eyebrow red">FOR BRANDS & PARTNERS</p><h2>SUPPORT THE SPORT.</h2><a className="primary" href="mailto:hello@tngotv.com?subject=Shooting%20Sports%20partnership">Partner</a></div></section>
    <section className="destinationSection destinationClosing"><h2>MORE ON TNGO.</h2><div className="destinationActions"><a className="primary" href="/watch">Watch</a><a className="ghost" href="/academy">Academy</a></div></section>
    <p className="sportsPhotoCredit" id="photo-credit">Photo: Vadim Grishankin / Mil.ru, <a href="https://commons.wikimedia.org/wiki/File:Open_division_competitor_at_the_2017_IPSC_Rifle_World_Shoot.jpg">Wikimedia Commons</a>, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>
    <footer><a href="/">TNGO TV</a><a href="/creators">Creators</a></footer>
  </main></>;
}
