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

      <section className="safety" id="academy">
        <div className="safetyIntro"><p className="eyebrow">TNGO ACADEMY</p><h2>KNOW MORE.<br/>BE READY.</h2><p>Explore courses in responsible ownership, precision shooting, reloading and preparedness.</p><Link className="darkButton" href="/academy">Explore Academy →</Link></div>
        <div className="homeCoursePreview"><p className="eyebrow">UPCOMING COURSE</p><h3>FIREARMS 101</h3><p>Safe Storage · Responsible Ownership · Critical Gun Care</p><Link href="/academy/upcoming/firearms-101">View course →</Link></div>
      </section>

      <section className="originSection" id="tngo-origin">
        <div className="originIntro">
          <p className="eyebrow red">TNGO ORIGIN</p>
          <h2>Original programming.<br />Owned signal.</h2>
          <p>Our exclusive TNGO produced original programming. More information coming soon.</p>
          <span>TRAILERS COMING SOON</span>
        </div>
        <HomeMediaPlayer
          eyebrow="TNGO ORIGIN"
          title="Exclusive programming starts here."
          pendingLabel="Trailers coming soon"
        />
      </section>

      <HomepagePartnerSlot slot="home_after_origin" enabled={accepted} />

      <section className="homeVisualGateway homeCreatorGateway" id="creators"><a className="gatewayPhoto" href="/creators" aria-label="Explore Creators and Studio"><img src="/hardy/carbon-hunter-poster.jpg" alt="A mountain journey from the official Hardy Rifles film Carbon Hunter" width="676" height="1280" loading="lazy" /><span>CARBON HUNTER · OFFICIAL HARDY RIFLES FILM</span></a><div><p className="eyebrow">TNGO CREATORS</p><h2>YOUR STORIES.<br />YOUR AUDIENCE.</h2><p>Pitch a film, build an Academy course or create an official channel. Give your work a home on TNGO.</p><p>An independent home for lawful firearms businesses, instructors and creators. Explore how to join and agree rights and commercial terms before release.</p><div className="destinationActions"><Link className="primary" href="/creators">Explore Creators & Studio →</Link><Link className="ghost" href="/creators#studio">Enter your workspace →</Link></div></div></section>

      <section className="homeVisualGateway homeSportsGateway" id="shooting-sports"><div><p className="eyebrow red">SHOOTING SPORTS · IN DEVELOPMENT</p><h2>BEYOND<br />THE SCORE.</h2><p>Competition. Competitor stories. Expert voices. A dedicated home for the sport is taking shape.</p><p>We champion the Second Amendment in the United States and advocate for responsible, lawful ownership worldwide.</p><p className="upcomingLabel">Channel programming in development · Broadcast dates to be announced</p><Link className="primary" href="/shooting-sports">Visit Shooting Sports →</Link></div><figure className="gatewaySportsPhoto"><a href="/shooting-sports"><img src="/editorial/ipsc-rifle-world-shoot-2017.jpg" alt="An Open division competitor at the 2017 IPSC Rifle World Shoot in Russia" width="1200" height="800" loading="lazy" /></a><figcaption>2017 IPSC Rifle World Shoot · Archive photograph<br />Vadim Grishankin / Mil.ru · <a href="https://commons.wikimedia.org/wiki/File:Open_division_competitor_at_the_2017_IPSC_Rifle_World_Shoot.jpg">Source</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Unchanged</figcaption></figure></section>

      <section className="mediaBrandsGateway" id="brands"><div><p className="eyebrow">THE BRANDS CHANNEL</p><h2>BEHIND THE BRANDS.</h2><p>The films, people and ideas behind the names you know. Explore official brand channels in one place.</p><Link className="primary" href="/manufacturers">Explore the Brands channel →</Link></div><div className="mediaBrandMarks" aria-label="Featured in the Brands channel"><img src="/hardy/hardy-logo-white.png" alt="Hardy Rifles" width="494" height="491" loading="lazy" /><img src="/brands/pof/pof-horizontal-white.png" alt="POF USA" width="1800" height="540" loading="lazy" /><img src="/brands/archon/archon-wordmark-white-transparent.png" alt="Archon Firearms" loading="lazy" /><img src="/brands/grayboe/grayboe-wordmark-white.png" alt="Grayboe" loading="lazy" /></div></section>

      <section className="charter" id="charter"><div className="charterTitle"><p className="eyebrow">OUR EDITORIAL COMMITMENT</p><h2>INDEPENDENCE<br />HAS A STANDARD.</h2><p>Independent by design. Fair in coverage. Truthful in reporting. Major brands, smaller manufacturers, start-ups and innovators deserve the same fair opportunity to be heard.</p><span>COMMERCIAL ACCESS NEVER BUYS AN EDITORIAL OUTCOME</span></div><div className="principles">{[
        ["No pay-to-rank", "Sponsorship must not buy a favourable verdict, an editorial ranking or silence. Paid placements must be recognisable as commercial content."],
        ["Fair evaluation", "Our commitment is to assess products against disclosed criteria, with context and limitations explained. Brand size and advertising spend must not determine the conclusion."],
        ["Visible interests", "Relevant samples, travel, affiliate interests and commercial relationships should be disclosed beside the work so viewers can judge the context."],
        ["Accountable reporting", "Material corrections should be explained and attached to the work. Send concerns or a correction request to hello@tngotv.com."],
      ].map(([title, copy], index) => <article key={title}><b>0{index + 1}</b><div><h3>{title}</h3><p>{copy}</p></div></article>)}</div></section>

      <section className="huntingSection" id="hunting-the-world">
        <div>
          <p className="eyebrow">HUNTING THE WORLD</p>
          <h2>The world beyond<br />the firing line.</h2>
        </div>
        <div>
          <p>A dedicated channel in development exploring the world of hunting, with plans for magazine shows, filmed hunts, original programming and practical advice. Programmes and release dates will be announced when confirmed.</p>
          <div className="huntingSignal"><span>FIELD STORIES</span><span>REAL HUNTS</span><span>ORIGINAL PROGRAMMING</span><span>PRACTICAL ADVICE</span></div>
        </div>
      </section>

      <div className="partnerPlacementPair">
        <HomepagePartnerSlot slot="home_after_hunting" enabled={accepted} />
        <HomepagePartnerSlot slot="home_before_events" enabled={accepted} />
      </div>

      <section className="cta" id="events">
        <p className="eyebrow">TNGO EVENTS</p><h2>Live gatherings.<br />Independent signal.</h2>
        <p>Premieres, match coverage and community events will be announced as schedules and broadcast plans are confirmed.</p>
        <div><a className="primary" href="mailto:hello@tngotv.com">Register interest →</a><a className="ghost" href="mailto:creators@tngotv.com">Apply as a creator</a></div>
      </section>

      <footer>
        <a className="brand" href="#top" aria-label="TNGO TV home"><img src="/tngo-logo.png" alt="TNGO" /><span>TV</span></a>
        <p>Built for Freedom. Built for Independence. Built for Shooters.</p>
        {socialProfiles.length > 0 && <nav className="officialSocials" aria-label="Official TNGO social profiles">{socialProfiles.map((profile) => <a key={profile.provider} href={profile.profileUrl}>{profile.label}</a>)}</nav>}
        <span>© 2026 TNGO TV · 18+</span>
      </footer>
    </main>
  );
}
