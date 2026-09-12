"use client";

import { useEffect, useState } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { HomeMediaPlayer } from "./home-media-player";
import { HomepagePartnerSlot } from "./homepage-partner-slot";
import { SiteHeader } from "./site-header";
import "./destination-visual.css";
import { TngoAgeGate, useTngoAgeGate } from "./age-gate";

export default function Home() {
  const { accepted, accept } = useTngoAgeGate();
  const [socialProfiles, setSocialProfiles] = useState<Array<{ provider: string; label: string; profileUrl: string }>>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/tngo-socials", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<{ profiles: Array<{ provider: string; label: string; profileUrl: string }> }> : Promise.reject())
      .then((result) => active && setSocialProfiles(result.profiles))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  function watchFeaturedFilm(event: ReactMouseEvent<HTMLAnchorElement>) {
    const playButton = document.querySelector<HTMLButtonElement>("#watch .homePlayerPlayCue");
    if (!playButton) return;
    event.preventDefault();
    playButton.click();
    document.getElementById("watch")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main className="homeBroadcast mediaHome">
      <TngoAgeGate accepted={accepted} onAccept={accept} />

      <SiteHeader home />

      <section className="broadcastHero mediaStoryHero" id="top">
        <img className="broadcastHeroImage" src="/hardy/carbon-hunter-poster.jpg" alt="A mountain journey from the film Carbon Hunter" width="676" height="1280" fetchPriority="high" />
        <div className="broadcastHeroShade" />
        <div className="broadcastHeroCopy">
          <p className="eyebrow">TNGO TV · INDEPENDENT MEDIA</p>
          <h1>THE STORIES.<br />THE PEOPLE.<br /><em>THE SPORT.</em></h1>
          <p>Films that take you there. People with something to share. A home for shooting sports, field stories and knowledge.</p>
          <div className="heroActions"><a className="primary" href="#watch" onClick={watchFeaturedFilm}>▶ &nbsp; Watch now</a><a className="ghost" href="#explore">Explore TNGO →</a></div>
        </div>
        <div className="broadcastSignature"><span>ON SCREEN · CARBON HUNTER</span><span>From the official Hardy Rifles channel</span></div>
      </section>
      <nav className="mediaExploreRail" id="explore" aria-label="Explore TNGO">
        <a href="/watch"><span>WATCH</span><strong>Find your next film.</strong><small>Published films on TNGO ↗</small></a>
        <a href="/shooting-sports"><span>FOLLOW</span><strong>Inside the sport.</strong><small>Explore the channel in development ↗</small></a>
        <a href="/academy"><span>LEARN</span><strong>Take your knowledge further.</strong><small>Explore Academy course plans ↗</small></a>
      </nav>

      <section className="playerSection" id="watch">
        <div className="playerIntro">
          <p className="eyebrow red">FEATURED FILM · HARDY RIFLES</p>
          <h2>Watch Carbon Hunter.</h2>
          <p>A journey into the mountains. Watch the film from Hardy Rifles’ official channel.</p>

        </div>
        <HomeMediaPlayer
          eyebrow="HARDY RIFLES · OFFICIAL CHANNEL"
          title="Carbon Hunter"
          source="/hardy/carbon-hunter.mp4"
          captions="/hardy/carbon-hunter.vtt"
          poster="/hardy/carbon-hunter-poster.jpg"
          artwork="/hardy/carbon-hunter-poster.jpg"
          sourceDisclosure="From Hardy Rifles’ official channel."
        />
      </section>

      <section className="homeVisualGateway homeSportsGateway" id="shooting-sports"><div><p className="eyebrow red">SHOOTING SPORTS · IN DEVELOPMENT</p><h2>BEYOND<br />THE SCORE.</h2><p>Competition. Competitor stories. Expert voices. A dedicated home for the sport is taking shape.</p><p className="upcomingLabel">Programming in development · Dates to be announced</p><Link className="primary" href="/shooting-sports">Visit Shooting Sports →</Link></div><figure className="gatewaySportsPhoto"><a href="/shooting-sports"><img src="/editorial/ipsc-rifle-world-shoot-2017.jpg" alt="An Open division competitor at the 2017 IPSC Rifle World Shoot in Russia" width="1200" height="800" loading="lazy" /></a><figcaption>2017 IPSC Rifle World Shoot · Archive photograph<br />Vadim Grishankin / Mil.ru · <a href="https://commons.wikimedia.org/wiki/File:Open_division_competitor_at_the_2017_IPSC_Rifle_World_Shoot.jpg">Source</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Unchanged</figcaption></figure></section>

      <section className="mediaAcademy" id="academy">
        <div><p className="eyebrow">TNGO ACADEMY</p><h2>KNOWLEDGE<br />WORTH KEEPING.</h2><p>Build your understanding. Explore the courses taking shape in responsible ownership, precision shooting and reloading.</p><a className="primary" href="/academy">Explore Academy →</a></div>
        <div className="mediaCourseList"><p className="eyebrow">COURSES IN PREPARATION</p>
          <Link href="/academy/upcoming/firearms-101"><span><strong>Firearms 101</strong><small>Safe Storage · Responsible Ownership · Critical Gun Care</small></span><b aria-hidden="true">↗</b></Link>
          <Link href="/academy/upcoming/get-prs-ready"><span><strong>Get PRS Ready</strong><small>View the course plan</small></span><b aria-hidden="true">↗</b></Link>
          <Link href="/academy/upcoming/reloading-beginner"><span><strong>Reloading – Beginner</strong><small>View the course plan</small></span><b aria-hidden="true">↗</b></Link>
        </div>
      </section>

      <section className="mediaComingUp" aria-label="Programming in development">
        <div className="mediaComingHeading"><p className="eyebrow">THE NEXT CHAPTER</p><h2>MORE STORIES<br />ARE TAKING SHAPE.</h2><p>New channels and original programming, with release details to follow.</p></div>
        <div className="mediaComingList">
          <article id="tngo-origin"><p className="eyebrow">TNGO ORIGIN</p><h3>Our lens. Original stories.</h3><p>Our exclusive TNGO produced original programming. More information coming soon.</p><span>Trailers coming soon</span></article>
          <article id="hunting-the-world"><p className="eyebrow">HUNTING THE WORLD</p><h3>Out there, a story awaits.</h3><p>A dedicated channel in development exploring the world of hunting. Field stories, filmed hunts and the people behind them.</p><span>Programming in development</span></article>
        </div>
      </section>

      <HomepagePartnerSlot slot="home_after_origin" enabled={accepted} />
      <div className="partnerPlacementPair"><HomepagePartnerSlot slot="home_after_hunting" enabled={accepted} /><HomepagePartnerSlot slot="home_before_events" enabled={accepted} /></div>

      <section className="mediaCreatorInvitation" id="creators"><div><p className="eyebrow">TNGO CREATORS</p><h2>THE NEXT STORY<br />COULD BE YOURS.</h2><p>Make films. Share what you know. Build a channel with a point of view.</p><div className="destinationActions"><a className="primary" href="/creators">Explore Creators & Studio →</a><a className="ghost" href="/creators#studio">Enter your workspace →</a></div></div><div className="mediaCreatorAside"><span>FILMMAKERS / INSTRUCTORS / BRANDS</span><p>An independent home for lawful firearms businesses, instructors and creators. Bring your work; agree rights and commercial terms before release.</p><a href="mailto:creators@tngotv.com">Tell us what you’re making ↗</a></div></section>

      <section className="mediaBrandsGateway" id="brands"><div><p className="eyebrow">THE BRANDS CHANNEL</p><h2>BEHIND THE BRANDS.</h2><p>The films, people and ideas behind the names you know. Explore official brand channels in one place.</p><Link className="primary" href="/manufacturers">Explore the Brands channel →</Link></div><div className="mediaBrandMarks" aria-label="Featured in the Brands channel"><img src="/hardy/hardy-logo-white.png" alt="Hardy Rifles" width="494" height="491" loading="lazy" /><img src="/brands/pof/pof-horizontal-white.png" alt="POF USA" width="1800" height="540" loading="lazy" /><img src="/brands/archon/archon-wordmark-white-transparent.png" alt="Archon Firearms" loading="lazy" /><img src="/brands/grayboe/grayboe-wordmark-white.png" alt="Grayboe" loading="lazy" /></div></section>

      <section className="mediaEditorial" id="charter"><div><p className="eyebrow">OUR EDITORIAL COMMITMENT</p><h2>INDEPENDENT.<br />AND ACCOUNTABLE.</h2><p>Fair coverage. Clear interests. Room for every voice, from established names to new ideas.</p><span>COMMERCIAL ACCESS NEVER BUYS AN EDITORIAL OUTCOME</span></div><div className="mediaPrinciples">{[
        ["No pay-to-rank", "Sponsorship must not buy a favourable verdict, an editorial ranking or silence. Paid placements must be recognisable as commercial content."],
        ["Fair evaluation", "Our commitment is to assess products against disclosed criteria, with context and limitations explained. Brand size and advertising spend must not determine the conclusion."],
        ["Visible interests", "Relevant samples, travel, affiliate interests and commercial relationships should be disclosed beside the work so viewers can judge the context."],
        ["Accountable reporting", "Material corrections should be explained and attached to the work. Send concerns or a correction request to hello@tngotv.com."],
      ].map(([title, copy]) => <details key={title}><summary>{title}</summary><p>{copy}</p></details>)}</div></section>

      <section className="mediaEvents" id="events"><div><p className="eyebrow">TNGO EVENTS · IN DEVELOPMENT</p><h2>BE PART OF WHAT’S NEXT.</h2><p>Premieres, gatherings and match coverage. Dates and broadcast plans will follow when confirmed.</p></div><a className="primary" href="mailto:hello@tngotv.com">Register interest →</a></section>

      <footer>
        <a className="brand" href="#top" aria-label="TNGO TV home"><img src="/tngo-logo.png" alt="TNGO" /><span>TV</span></a>
        <div><p>Built for Freedom. Built for Independence. Built for Shooters.</p><p className="mediaFooterMission">We champion the Second Amendment in the United States and advocate for responsible, lawful ownership worldwide.</p></div>
        {socialProfiles.length > 0 && <nav className="officialSocials" aria-label="Official TNGO social profiles">{socialProfiles.map((profile) => <a key={profile.provider} href={profile.profileUrl}>{profile.label}</a>)}</nav>}
        <span>© 2026 TNGO TV · 18+</span>
      </footer>
    </main>
  );
}
