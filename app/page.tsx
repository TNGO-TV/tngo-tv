"use client";

import { useEffect, useState } from "react";
import type { MouseEvent as ReactMouseEvent, ReactNode } from "react";
import Link from "next/link";
import { HomeMediaPlayer } from "./home-media-player";
import { HomepagePartnerSlot } from "./homepage-partner-slot";
import { SiteHeader } from "./site-header";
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

const shows = [
  ["ORIGINAL · FIELD TEST", "The Dust Standard", "Four carbines. 2,000 rounds each. No sponsor edits.", "47:16", "ember"],
  ["RANGE STORY", "The Last Public Lane", "How a family range became a regional training ground.", "22:08", "steel"],
  ["MAKER PROFILE", "Built Small. Tested Hard.", "A six-person Arizona shop takes on the duty-optic category.", "18:42", "sand"],
] as const;

const lessons = [
  ["01", "Start here", "The four universal safety rules", "06:14"],
  ["02", "Know your pistol", "Controls, condition checks and safe handling", "12:08"],
  ["03", "Cleaning basics", "Field-strip, inspect, clean and reassemble", "18:32"],
  ["04", "Safe storage", "Home, vehicle and child-access prevention", "09:47"],
  ["05", "Know your rifle", "Action types, controls and safe familiarisation", "15:21"],
  ["06", "Range ready", "Transport, etiquette and first-visit preparation", "11:05"],
] as const;

const creatorEconomics = [
  ["Membership pool", "55%", "of net member revenue, allocated by qualified watch-time and member support"],
  ["Direct channel members", "80%", "to the creator after payment fees, with portable member export"],
  ["Creator-sold sponsor", "85%", "to the creator; disclosure and suitability review required"],
  ["Platform-sold sponsor", "60%", "to the creator on their inventory; no editorial consideration"],
  ["Tips & premieres", "90%", "to the creator after payment fees and chargebacks"],
] as const;

const brandBenefits = [
  ["Verified identity", "An authentic logo, a separate TNGO Verified Brand badge and permanent official-channel authorship."],
  ["Direct audience", "Product education, ownership guidance and company stories live together on the brand’s own channel."],
  ["Protected context", "Brand-supplied material stays distinct from TNGO reviews, reporting, scoring and editorial conclusions."],
  ["Channel control", "Your official films, product education and company stories stay organised on a channel your audience can return to."],
] as const;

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
    <main>
      <TngoAgeGate accepted={accepted} onAccept={accept} />

      <SiteHeader home />

      <section className="hero" id="top">
        <div className="signal"><span /> TNGO TV · INDEPENDENT FIREARMS MEDIA NETWORK</div>
        <div className="heroCopy">
          <p className="series">STREAMING · STORIES · LIVE EVENTS</p>
          <h1>The network<br /><em>for shooters.</em></h1>
          <p className="heroPromise">Official channel films now. Originals, Academy and live events next.</p>
          <p className="lead">One focused media platform for the stories, people, products and disciplines the mainstream would rather ignore.</p>
          <p className="heroEditorialStandard">Independent by design. Fair in coverage. Truthful in reporting.</p>
          <div className="heroActions">
            <a className="primary" href="#watch" onClick={watchFeaturedFilm}>▶ &nbsp; Watch Carbon Hunter</a>
            <a className="ghost" href="#brands">Browse channels ↘</a>
          </div>
        </div>
        <section className="heroMediaWall" aria-label="Featured TNGO programming and official channels">
          <a className="heroFeature" href="#watch" onClick={watchFeaturedFilm} aria-label="Play Carbon Hunter in the TNGO player">
            {/* Authentic supplied media is served directly; keep the original crop and provenance. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/hardy/carbon-hunter-hero.webp" alt="" />
            <span className="heroMediaShade" aria-hidden="true" />
            <span className="heroMediaSignal">NOW ON TNGO</span>
            <span className="heroPlayIcon" aria-hidden="true">▶</span>
            <span className="heroMediaCopy"><small>From Hardy Rifles’ official channel.</small><strong>Carbon Hunter</strong><em>Brand-supplied channel film · Play in the TNGO player</em></span>
          </a>
          <div className="heroChannelRail">
            <Link href="/manufacturers/pof-usa" aria-label="Open the POF USA official channel">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brands/pof/media/pof-compact-rifle-sunset.webp" alt="" />
              <span><small>From POF USA’s official channel.</small><strong>POF USA</strong></span>
            </Link>
            <Link href="/manufacturers/archon-firearms" aria-label="Open the Archon Firearms official channel">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brands/archon/media/archon-pistol-lineup-red.webp" alt="" />
              <span><small>From Archon Firearms’ official channel.</small><strong>Archon Firearms</strong></span>
            </Link>
            <Link href="/manufacturers/grayboe-rifle-stocks" aria-label="Open the Grayboe Rifle Stocks official channel">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brands/grayboe/media/grayboe-phoenix-2-mountains.webp" alt="" />
              <span><small>From Grayboe Rifle Stocks’ official channel.</small><strong>Grayboe</strong></span>
            </Link>
          </div>
        </section>
        <div className="heroFoot"><span>Built for Freedom.</span><span>Built for Independence.</span><span>Built for Shooters.</span></div>
      </section>

      <nav className="homeCategories" aria-label="Browse content categories">
        <a href="#brands"><strong>Official channels</strong><span>Browse brand films</span></a>
        <a href="#academy"><strong>Academy</strong><span>Courses in development</span></a>
        <a href="#tngo-origin"><strong>TNGO Origin</strong><span>Originals coming soon</span></a>
        <a href="#shooting-sports"><strong>Shooting Sports</strong><span>Explore the channel plans</span></a>
        <a href="#hunting-the-world"><strong>Hunting the World</strong><span>Explore the channel plans</span></a>
        <a href="#events"><strong>Events</strong><span>Future live programming</span></a>
      </nav>

      <section className="playerSection" id="watch">
        <div className="playerIntro">
          <p className="eyebrow red">THE TNGO PLAYER</p>
          <h2>Watch Carbon Hunter.</h2>
          <p>A film from Hardy Rifles’ official channel. Watch here, then explore the founding brands below.</p>
          <div className="playerFacts"><span>Embedded first-party experience</span><span>Captions and chapter-ready</span><span>Official and editorial labels retained</span></div>
        </div>
        <HomeMediaPlayer
          eyebrow="TNGO PLAYER SHOWCASE"
          title="Carbon Hunter"
          source="/hardy/carbon-hunter.mp4"
          captions="/hardy/carbon-hunter.vtt"
          poster="/hardy/carbon-hunter-poster.jpg"
          artwork="/hardy/carbon-hunter-hero.webp"
          sourceDisclosure="From Hardy Rifles’ official channel."
        />
      </section>

      <section className="channels" id="brands">
        <Heading kicker="VERIFIED BRAND CHANNELS" title={<>Straight from<br />the source.</>} side="Official channels and TNGO editorial coverage are structurally and visibly separate." />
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
        <div className="channelRule"><b>IDENTITY YOU CAN SEE</b><span>✓ TNGO Verified Brand</span><span>Official channel authorship</span><span>TNGO editorial</span><p>The verification badge is always separate from the authentic brand logo. Every official item retains its source line; reviews and reporting remain independent TNGO editorial work.</p></div>

      </section>

      <section className="safety" id="academy">
        <div className="safetyIntro">
          <p className="eyebrow">ACADEMY · IN DEVELOPMENT</p>
          <h2>Knowledge makes<br />ownership safer.</h2>
          <p>Academy is the parent learning channel. Firearms 101 is its first subchannel: a permanent, searchable foundation for safe handling, familiarisation, storage, cleaning and maintenance.</p>
          <a className="darkButton" href="/academy/firearms-101">Explore Firearms 101 →</a>
        </div>
        <div className="lessonGrid" id="firearms-101">
          {lessons.map((lesson, index) => (
            <article key={lesson[0]}>
              <div className="lessonIcon">{index === 2 ? "✦" : index === 3 ? "▣" : "◎"}</div>
              <div><small>LESSON {lesson[0]} · {lesson[1]}</small><h3>{lesson[2]}</h3><p>Planned instructor review · Chapters + transcript</p></div><b>{lesson[3]}</b>
            </article>
          ))}
        </div>
      </section>

      <section className="embedProposition">
        <div><p className="eyebrow">THE BLACK SCREEN ENDS HERE</p><h2>Your channel.<br />On your website.</h2></div>
        <div><p>Embed the TNGO player into your own website and carry a live feed directly from your official TNGO channel—without handing the audience journey back to a platform that suppresses firearms content.</p><p>Independent servers. Independent video feeds. A network founded on the principles of freedom.</p><span>EMBEDDED TNGO PLAYER · OFFICIAL SOURCE LABELS · DIRECT AUDIENCE</span></div>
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

      <section className="content">
        <Heading kicker="IN DEVELOPMENT" title="Programme concepts." side="Illustrative formats are clearly marked until reviewed programming is released." />
        <div className="showGrid">
          {shows.map((show, index) => (
            <article className={`show ${show[4]}`} key={show[1]}>
              <div className="showVisual"><span className="showIcon">{index === 0 ? "◎" : index === 1 ? "⌖" : "◇"}</span><span className="duration">{show[3]}</span>{index === 0 && <span className="premiere">FORMAT CONCEPT</span>}</div>
              <div className="showBody"><p className="tag">{show[0]}</p><h3>{show[1]}</h3><p>{show[2]}</p><small>Illustrative programme concept</small></div>
            </article>
          ))}
        </div>
      </section>

      <section className="review">
        <div><p className="eyebrow red">ILLUSTRATIVE OPEN SCORECARD</p><h2>A fair standard makes room for better ideas.</h2><p>Big manufacturers, smaller makers, start-ups and innovators are evaluated against the same published protocol. Reach, ad spend and company size never change the test.</p></div>
        <div className="score"><div className="scoreTop"><span>SAMPLE FIELD TEST</span><b>CONCEPT DATA</b></div><div className="scoreProduct"><div className="productGlyph">⌾</div><div><small>ILLUSTRATIVE PRODUCT</small><h3>Northline M2</h3><p>Fictional placeholder for interface testing</p></div><strong>8.4<small>/10</small></strong></div>{[["Durability", 9.1], ["Optical clarity", 8.3], ["Controls", 7.8], ["Value", 8.5]].map((metric) => <div className="metric" key={metric[0]}><span>{metric[0]}</span><i><b style={{ width: Number(metric[1]) * 10 + "%" }} /></i><strong>{metric[1]}</strong></div>)}<div className="disclose"><b>DISCLOSURE</b><span>Illustrative score and product; no real-world verdict is being published.</span></div></div>
      </section>

      <section className="charter" id="charter">
        <div className="charterTitle"><p className="eyebrow">THE FOUNDING DOCUMENT</p><h2>Independence is infrastructure.</h2><p>Independent by design. Fair in coverage. Truthful in reporting. The same standard gives smaller manufacturers, start-ups and innovators a fair opportunity to shine.</p><span>COMMERCIAL ACCESS NEVER BUYS AN EDITORIAL OUTCOME</span></div>
        <div className="principles">
          {[
            ["No pay-to-rank", "Sponsors may fund programming. They cannot buy a verdict, score, placement or silence."],
            ["One published standard", "Every product—major brand or garage startup—is measured against the same disclosed protocol."],
            ["Visible interests", "Samples, travel, affiliate revenue, ownership and commercial relationships appear beside the work."],
            ["A real corrections record", "Material changes are timestamped, explained and permanently attached to the story."],
          ].map((principle, index) => <article key={principle[0]}><b>0{index + 1}</b><div><h3>{principle[0]}</h3><p>{principle[1]}</p></div></article>)}
        </div>
      </section>

      <section className="homeBrandInformation" aria-label="For brands">
        <div className="brandBenefits">
          <div className="brandBenefitsLead"><p className="eyebrow red">WHY BRANDS JOIN</p><h2>A direct channel.<br />Credibility intact.</h2><p>Billions of social accounts look enticing, yet brands can spend heavily to reach an audience the platform is actively suppressing. TNGO replaces rented reach with a live channel, an active community and durable brand access.</p></div>
          <div className="brandBenefitsGrid">{brandBenefits.map((benefit, index) => <article key={benefit[0]}><b>0{index + 1}</b><h3>{benefit[0]}</h3><p>{benefit[1]}</p></article>)}</div>
        </div>
      </section>

      <section className="economics" id="creators">
        <Heading kicker="EQUAL CREATOR ECONOMICS" title={<>Build an audience.<br />Keep the upside.</>} side="The same published economics apply to every eligible creator. Rights stay portable and performance remains auditable." />
        <div className="equalityPromise"><b>ONE ECONOMIC STANDARD</b><p>No tiers. No artificial milestones. No pay-to-reach gates. Founding creators and aspiring channel owners enter on a level playing field. Your channel is yours.</p></div>
        <div className="moneyGrid">{creatorEconomics.map((item) => <article key={item[0]}><span>{item[0]}</span><strong>{item[1]}</strong><p>{item[2]}</p></article>)}</div>
        <p className="fine">Creators retain their intellectual property and license it non-exclusively. TNGO owns only commissioned originals under a separate agreement. Final rates remain subject to the same published payment-cost model for everyone.</p>
      </section>

      <section className="sports" id="shooting-sports">
        <p className="eyebrow red">SHOOTING SPORTS</p><h2>Your freedom. Your sport. A permanent home.</h2>
        <p className="sportsLead">An independent home for lawful firearms businesses, instructors, creators and the people they serve. We champion the Second Amendment in the United States and advocate for responsible, lawful ownership worldwide. Through films, education and shooting sports, we give this community the space to build, teach and be heard.</p>
        <div className="sportsGrid"><article><b>01</b><h3>Live competition</h3><p>Event coverage and recaps designed around the stage, squad and athlete—not an algorithmic clip feed.</p></article><article><b>02</b><h3>Original shows</h3><p>Magazine programmes and reality series that give disciplines, clubs and competitors room to breathe.</p></article><article><b>03</b><h3>Expert voices</h3><p>Discussions with leading experts and professional shooters, grounded in responsible readiness.</p></article></div>
      </section>

      <section className="huntingSection" id="hunting-the-world">
        <div>
          <p className="eyebrow">HUNTING THE WORLD</p>
          <h2>The world beyond<br />the firing line.</h2>
        </div>
        <div>
          <p>A dedicated channel exploring the world of hunting, including magazine shows, real live hunts, original programming, advice and everything in between.</p>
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
        <span>© 2026 TNGO TV · 18+ · No commerce</span>
      </footer>
    </main>
  );
}

function Heading({ kicker, title, side }: { kicker: string; title: ReactNode; side: string }) {
  return <div className="sectionHead"><div><p className="eyebrow red">{kicker}</p><h2>{title}</h2></div><p>{side}</p></div>;
}
