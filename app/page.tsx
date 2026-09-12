"use client";

import { useEffect, useState } from "react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import Link from "next/link";
import { HomeMediaPlayer } from "./home-media-player";
import { HomepagePartnerSlot } from "./homepage-partner-slot";
import { SiteHeader } from "./site-header";
import "./destination-visual.css";
import { TngoAgeGate, useTngoAgeGate } from "./age-gate";

type FoundingBrandChannel = {
  slug: string;
  name: string;
  description: string;
  officialChannelDisclosure: string;
  channelPath: string;
  hero: {
    image: string;
    alt: string;
    position: string;
  };
  logo: {
    card: string;
    compact: string;
    hero: string;
    alt: string;
    surface: "light" | "dark";
  };
};

export default function Home() {
  const { accepted, accept } = useTngoAgeGate();
  const [channels, setChannels] = useState<FoundingBrandChannel[]>([]);
  const [socialProfiles, setSocialProfiles] = useState<Array<{ provider: string; label: string; profileUrl: string }>>([]);
  const [channelState, setChannelState] = useState<"loading" | "ready" | "empty" | "unavailable">("loading");

  useEffect(() => {
    let active = true;
    fetch("/api/v1/channels/founding-brands", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("verified channels unavailable");
        return response.json() as Promise<{ channels: FoundingBrandChannel[] }>;
      })
      .then((result) => {
        if (!active) return;
        setChannels(result.channels);
        setChannelState(result.channels.length > 0 ? "ready" : "empty");
      })
      .catch(() => active && setChannelState("unavailable"));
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
    <main className="homeBroadcast">
      <TngoAgeGate accepted={accepted} onAccept={accept} />

      <SiteHeader home />

      <section className="broadcastHero" id="top">
        <img className="broadcastHeroImage" src="/hardy/carbon-hunter-hero.webp" alt="" />
        <div className="broadcastHeroShade" />
        <div className="broadcastHeroCopy">
          <p className="eyebrow">FEATURED FILM · HARDY RIFLES</p>
          <h1>CARBON<br />HUNTER.</h1>
          <p>From the official Hardy Rifles channel.</p>
          <div className="heroActions"><a className="primary" href="#watch" onClick={watchFeaturedFilm}>▶ &nbsp; Watch now</a><Link className="ghost" href="/watch">Explore films →</Link></div>
        </div>
        <div className="broadcastSignature">TNGO TV <span>BUILT FOR SHOOTERS.</span></div>
      </section>
      <nav className="broadcastChannelRail" aria-label="Featured official channels">
        {[["pof-usa","POF USA","/brands/pof/media/pof-compact-rifle-sunset.webp"],["archon-firearms","Archon Firearms","/brands/archon/media/archon-pistol-lineup-red.webp"],["grayboe-rifle-stocks","Grayboe","/brands/grayboe/media/grayboe-phoenix-2-mountains.webp"]].map(([slug,name,image])=><Link key={slug} href={`/manufacturers/${slug}`}><img src={image} alt=""/><span><small>OFFICIAL CHANNEL</small><strong>{name}</strong></span><b aria-hidden="true">↗</b></Link>)}
      </nav>

      <nav className="homeCategories" aria-label="Browse content categories">
        <a href="#brands"><strong>Official channels</strong><span>Browse brand films</span></a>
        <a href="/academy"><strong>Academy</strong><span>Explore the courses</span></a>
        <a href="#tngo-origin"><strong>TNGO Origin</strong><span>Originals coming soon</span></a>
        <a href="/shooting-sports"><strong>Shooting Sports</strong><span>Explore the channel</span></a>
        <a href="#hunting-the-world"><strong>Hunting the World</strong><span>Coming soon</span></a>
        <a href="#events"><strong>Events</strong><span>Future live programming</span></a>
      </nav>

      <section className="playerSection" id="watch">
        <div className="playerIntro">
          <p className="eyebrow red">FEATURED FILM</p>
          <h2>Watch Carbon Hunter.</h2>
          <p>A film from Hardy Rifles’ official channel. Watch here, then explore the founding brands below.</p>

        </div>
        <HomeMediaPlayer
          eyebrow="HARDY RIFLES · OFFICIAL CHANNEL"
          title="Carbon Hunter"
          source="/hardy/carbon-hunter.mp4"
          captions="/hardy/carbon-hunter.vtt"
          poster="/hardy/carbon-hunter-poster.jpg"
          artwork="/hardy/carbon-hunter-hero.webp"
          sourceDisclosure="From Hardy Rifles’ official channel."
        />
      </section>

      <section className="channels" id="brands">
        <Heading kicker="VERIFIED BRAND CHANNELS" title="THE CHANNELS." side="Films, stories and product knowledge. Direct from the brands." />
        {channelState === "loading" && <p className="channelStatus">Loading the founding brand channels…</p>}
        {channelState === "unavailable" && <p className="channelStatus error">The founding brand channels are temporarily unavailable. <Link href="/manufacturers">Try the channel directory</Link></p>}
        {channelState === "empty" && <p className="channelStatus">No official channels are available yet. <a href="/academy">Explore Academy</a></p>}
        {channelState === "ready" && (
          <div className="channelGrid">
            {channels.map((channel) => (
              <article key={channel.slug}>
                <div className="channelVisual">
                  <img className="channelVisualPhoto" src={channel.hero.image} alt="" style={{ objectPosition: channel.hero.position }} />
                  <span className="channelVisualShade" aria-hidden="true" />
                  <img className={`channelVisualLogo channelVisualLogo-${channel.slug}`} src={channel.logo.hero} alt={channel.logo.alt} />
                </div>
                <div className="channelIdentity"><span className="verified"><b>✓</b> TNGO Verified Brand</span><h3>{channel.name}</h3><p>{channel.officialChannelDisclosure}</p><small>{channel.description}</small></div>
                <a className="channelOpen" href={channel.channelPath}>Open official channel →</a>
              </article>
            ))}
          </div>
        )}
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

      <section className="homeVisualGateway homeCreatorGateway" id="creators"><a className="gatewayPhoto" href="/creators" aria-label="Explore Creators and Studio"><img src="/hardy/carbon-hunter-poster.jpg" alt="A mountain journey from the official Hardy Rifles film Carbon Hunter" width="676" height="1280" loading="lazy" /><span>CARBON HUNTER · OFFICIAL HARDY RIFLES FILM</span></a><div><p className="eyebrow">CREATORS & BRANDS</p><h2>YOUR STORIES.<br />YOUR AUDIENCE.</h2><p>Pitch a film, build an Academy course or create an official channel. Give your work a home on TNGO.</p><p>An independent home for lawful firearms businesses, instructors and creators. Explore how to join and agree rights and commercial terms before release.</p><div className="destinationActions"><Link className="primary" href="/creators">Explore Creators & Studio →</Link><Link className="ghost" href="/creators#studio">Enter your workspace →</Link></div></div></section>

      <section className="homeVisualGateway homeSportsGateway" id="shooting-sports"><div><p className="eyebrow red">SHOOTING SPORTS · IN DEVELOPMENT</p><h2>BEYOND<br />THE SCORE.</h2><p>Competition. Competitor stories. Expert voices. A dedicated home for the sport is taking shape.</p><p>We champion the Second Amendment in the United States and advocate for responsible, lawful ownership worldwide.</p><p className="upcomingLabel">Channel programming in development · Broadcast dates to be announced</p><Link className="primary" href="/shooting-sports">Visit Shooting Sports →</Link></div><figure className="gatewaySportsPhoto"><a href="/shooting-sports"><img src="/editorial/ipsc-rifle-world-shoot-2017.jpg" alt="An Open division competitor at the 2017 IPSC Rifle World Shoot in Russia" width="1200" height="800" loading="lazy" /></a><figcaption>2017 IPSC Rifle World Shoot · Archive photograph<br />Vadim Grishankin / Mil.ru · <a href="https://commons.wikimedia.org/wiki/File:Open_division_competitor_at_the_2017_IPSC_Rifle_World_Shoot.jpg">Source</a> · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · Unchanged</figcaption></figure></section>

      <section className="destinationSection destinationLight" id="for-brands"><p className="eyebrow">WHY BRANDS JOIN</p><h2>A DIRECT CHANNEL.<br />CREDIBILITY INTACT.</h2><div className="destinationColumns"><article><h3>Recognisable identity.</h3><p>Your authentic brand, a separate verification badge and clear official-channel authorship. Viewers know when they are watching material supplied by your company.</p></article><article><h3>A place to return to.</h3><p>Keep product education, company stories and official films together. Give your audience a channel they can explore beyond a single social post.</p></article><article><h3>Independent context.</h3><p>Official channels sit alongside the wider TNGO network while remaining distinct from its reviews and reporting. Commercial access does not buy an editorial outcome.</p></article></div><div className="destinationActions"><Link className="darkButton" href="/manufacturers">Explore official channels →</Link><a href="mailto:hello@tngotv.com?subject=Official%20channel%20enquiry">Discuss your brand channel →</a></div></section>

      <section className="destinationSection" id="distribution"><div className="destinationSectionHead"><div><p className="eyebrow red">BEYOND A SINGLE PLATFORM</p><h2>YOUR CHANNEL.<br />YOUR AUDIENCE.</h2></div><div><p>TNGO brings official films into a dedicated viewing experience with their source clearly identified. Channel Studio lets contributors prepare distribution plans and submit them for review.</p><p>Want TNGO video on your own website? Talk to us about the proposed embedded-player offering and your site’s requirements. Self-service website embedding is not available yet; availability and permissions must be agreed before integration.</p><a href="mailto:hello@tngotv.com?subject=TNGO%20website%20embedding%20enquiry">Discuss website embedding →</a></div></div></section>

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

function Heading({ kicker, title, side }: { kicker: string; title: ReactNode; side: string }) {
  return <div className="sectionHead"><div><p className="eyebrow red">{kicker}</p><h2>{title}</h2></div><p>{side}</p></div>;
}
