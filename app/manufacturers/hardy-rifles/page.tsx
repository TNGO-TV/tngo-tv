"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import "./hardy.css";
import { OfficialMediaLibrary } from "../official-media-library";

type Tab = "Featured" | "Series" | "Rifles" | "Owner’s Guide" | "Field Stories" | "About";

const tabs: Tab[] = ["Featured", "Series", "Rifles", "Owner’s Guide", "Field Stories", "About"];
const collections = [
  ["The Hardy Standard", "Built around the choices that make a Hardy a Hardy.", "01"],
  ["Inside Hardy", "Receivers, barrels and the people behind the work.", "02"],
  ["Class Hardy", "Practical explainers for owners and prospective owners.", "03"],
  ["Find Your Hardy", "Walk-throughs across the complete rifle line-up.", "04"],
  ["Hardy in the Wild", "Real rifles, real country and the stories between.", "05"],
  ["Tailor-Made", "A closer look at rifles built around one owner.", "06"],
] as const;

const titles = [
  { title: "Project X Carbon Hunter", eyebrow: "ARCHIVE SHORT · 9:16", duration: "00:25", collection: "Hardy in the Wild", tabs: ["Featured", "Rifles", "Field Stories"], model: "Carbon Hunter", playable: true },
  { title: "Journey of a Receiver — Part One", eyebrow: "INSIDE HARDY", duration: "01:04", collection: "Inside Hardy", tabs: ["Featured", "Series"], model: "Project X", playable: false },
  { title: "Journey of a Receiver — Part Two", eyebrow: "INSIDE HARDY", duration: "02:13", collection: "Inside Hardy", tabs: ["Series"], model: "Project X", playable: false },
  { title: "Project X Hunter Walk-Through", eyebrow: "CLASS HARDY", duration: "02:23", collection: "Class Hardy", tabs: ["Featured", "Rifles", "Owner’s Guide"], model: "Project X Hunter", playable: false },
  { title: "Changing the Hybrid Bolt Head", eyebrow: "OWNER’S GUIDE", duration: "01:49", collection: "Class Hardy", tabs: ["Owner’s Guide"], model: "Hybrid", playable: false },
  { title: "Advanced Primary Extraction", eyebrow: "ENGINEERING EXPLAINED", duration: "01:29", collection: "Class Hardy", tabs: ["Series", "Owner’s Guide"], model: "Project X", playable: false },
  { title: "South Island Rifle Walkers — 300 PRC", eyebrow: "FIELD STORY", duration: "00:30", collection: "Hardy in the Wild", tabs: ["Field Stories"], model: "Project X", playable: false },
  { title: "Meet Dan Hardy — The Maker", eyebrow: "MAKER PROFILE", duration: "03:48", collection: "Inside Hardy", tabs: ["Series", "About"], model: "Hybrid", playable: false },
] as const;

const models = [
  ["Hybrid", "Switch-barrel versatility without losing Hardy’s field-first character.", "Interchangeable platform"],
  ["Project X", "A precision hunting system shaped by simplicity, repeatability and strength.", "The Hardy benchmark"],
  ["Project X Hunter", "A confident all-round hunting rifle with a conventional stock profile.", "Purpose-built hunter"],
  ["Carbon Hunter", "Low carrying weight, carbon construction and match-grade performance.", "Built to go further"],
] as const;

const chapters = [
  [0, "Compromising nothing"],
  [5, "The calibre range"],
  [10, "Match-grade barrels"],
  [15, "Field set-up"],
  [20, "On target"],
] as const;

export default function HardyChannel() {
  const [tab, setTab] = useState<Tab>("Featured");
  const [query, setQuery] = useState("");
  const [following, setFollowing] = useState(() => typeof window !== "undefined" && localStorage.getItem("tngo:hardy:following") === "yes");
  const [saved, setSaved] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(localStorage.getItem("tngo:hardy:list") ?? "[]");
    } catch {
      return [];
    }
  });
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(() => typeof window === "undefined" ? 0 : Number(localStorage.getItem("tngo:hardy:progress") ?? 0));
  const videoRef = useRef<HTMLVideoElement>(null);

  const filtered = useMemo(() => titles.filter((item) => {
    const tabMatch = (item.tabs as readonly string[]).includes(tab);
    const q = query.trim().toLowerCase();
    return tabMatch && (!q || `${item.title} ${item.eyebrow} ${item.collection} ${item.model}`.toLowerCase().includes(q));
  }), [query, tab]);

  const toggleFollow = () => {
    const next = !following;
    setFollowing(next);
    localStorage.setItem("tngo:hardy:following", next ? "yes" : "no");
  };

  const toggleSaved = (title: string) => {
    const next = saved.includes(title) ? saved.filter((item) => item !== title) : [...saved, title];
    setSaved(next);
    localStorage.setItem("tngo:hardy:list", JSON.stringify(next));
  };

  const openPlayer = () => {
    setPlaying(true);
    requestAnimationFrame(() => document.getElementById("hardy-player")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const jumpTo = (seconds: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = seconds;
    videoRef.current.play();
  };

  return <main className="hardyPage">
    <header className="hardyTopbar">
      <Link className="tngoBrand" href="/"><img src="/tngo-logo.png" alt="TNGO"/><span>TV</span></Link>
      <nav aria-label="TNGO navigation"><Link href="/#watch">Watch</Link><Link href="/#brands">Brands</Link><Link href="/studio/hardy">Studio preview</Link></nav>
      <label className="hardySearch"><span>Search Hardy</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search films, rifles, guides…"/></label>
      <button className="listCount" onClick={() => setQuery(saved[0] ?? "")}>My List <b>{saved.length}</b></button>
    </header>

    <section className="hardyHero">
      <img className="hardyHeroImage" src="/hardy/carbon-hunter-hero.webp" alt="Hardy Carbon Hunter rifle in a dark studio setting"/>
      <div className="hardyHeroShade"/>
      <div className="hardyHeroContent">
        <div className="hardyIdentity">
          <div className="hardyMark"><img src="/hardy/hardy-logo-white.png" alt="Hardy — No Compromise"/></div>
          <div><div className="verifiedBrand"><b>✓</b> TNGO Verified Brand</div><p>From Hardy Rifles’ official channel.</p></div>
        </div>
        <p className="hardyKicker">THE HARDY STANDARD · NEW ZEALAND</p>
        <h1>Built light.<br/><em>Built Hardy.</em></h1>
        <p className="hardyLead">Precision hunting rifles shaped by demanding country, uncompromising engineering and the people who carry them.</p>
        <div className="hardyHeroActions">
          <button className="hardyPrimary" onClick={openPlayer}>▶ Play archive short</button>
          <button className="hardySecondary" onClick={toggleFollow}>{following ? "✓ Following" : "+ Follow"}</button>
          <button className="hardyIconButton" onClick={() => toggleSaved("Project X Carbon Hunter")} aria-label="Add featured film to My List">{saved.includes("Project X Carbon Hunter") ? "✓" : "+"}</button>
        </div>
        <div className="hardyMeta"><span>PROJECT X CARBON HUNTER</span><span>VERTICAL SHORT</span><span>24 SEC</span><span>CAPTIONS</span></div>
      </div>
      <aside className="heroRail"><span>01</span><b>CARBON HUNTER</b><small>Go lighter. Go further.</small></aside>
    </section>

    <nav className="channelTabs" aria-label="Hardy channel sections">
      {tabs.map((name) => <button className={tab === name ? "active" : ""} onClick={() => setTab(name)} key={name}>{name}</button>)}
    </nav>

    {playing && <section className="hardyPlayer" id="hardy-player">
      <div className="playerStage">
        <video ref={videoRef} controls autoPlay poster="/hardy/carbon-hunter-poster.jpg" onLoadedMetadata={(event) => { event.currentTarget.currentTime = Math.min(progress, event.currentTarget.duration - 0.1); }} onTimeUpdate={(event) => { const value = Math.floor(event.currentTarget.currentTime); setProgress(value); localStorage.setItem("tngo:hardy:progress", String(value)); }}>
          <source src="/hardy/carbon-hunter.mp4" type="video/mp4"/>
          <track default kind="captions" src="/hardy/carbon-hunter.vtt" srcLang="en" label="English"/>
        </video>
      </div>
      <div className="playerInfo">
        <button className="closePlayer" onClick={() => setPlaying(false)}>Close ×</button>
        <p className="hardyKicker">HARDY ARCHIVE SHORT · ORIGINAL 9:16 FORMAT</p><h2>Project X Carbon Hunter</h2>
        <p>A real Hardy short-form field introduction to the lightweight Project X Carbon Hunter. It is displayed in its original portrait frame and is never cropped into a television-shaped master.</p>
        <h3>Chapters</h3><div className="chapterList">{chapters.map(([time, label]) => <button onClick={() => jumpTo(time)} key={time}><b>00:{String(time).padStart(2, "0")}</b><span>{label}</span></button>)}</div>
        <details><summary>Captions & on-screen transcript</summary><p>Our hunters demand the best. Compromising nothing. From .223 Rem to .300 PRC. Precision match-grade barrels. Project X Carbon Hunter.</p></details>
      </div>
    </section>}

    <OfficialMediaLibrary
      slug="hardy-rifles"
      brandName="Hardy Rifles"
      disclosure="From Hardy Rifles’ official channel."
      logo="/hardy/hardy-logo-black.png"
      logoAlt="Hardy No Compromise emblem"
      logoSurface="light"
    />

    <section className="hardyContent">
      {progress > 1 && <section className="continueCard"><div><p className="hardyKicker">CONTINUE WATCHING</p><h2>Project X Carbon Hunter</h2><span><i style={{ width: `${Math.min(100, progress / 24.53 * 100)}%` }}/></span></div><button onClick={openPlayer}>Resume at 00:{String(progress).padStart(2, "0")} ▶</button></section>}

      <div className="sectionTitle"><div><p className="hardyKicker">{tab.toUpperCase()}</p><h2>{tab === "About" ? "The people. The place. The standard." : "Official films from Hardy."}</h2></div><p>{filtered.length} titles · supplied by Hardy Rifles</p></div>
      {tab === "About" ? <section className="aboutHardy"><div><h3>From Taupō to demanding country worldwide.</h3><p>Hardy’s official channel is the direct source for product walk-throughs, engineering stories, owner education and films from the field. TNGO’s independent reviews and reporting remain separately labelled and editorially controlled.</p></div><div className="originCard"><span>OFFICIAL CHANNEL</span><b>Brand-supplied</b><small>Internal provenance retained</small><span>INDEPENDENT COVERAGE</span><b>TNGO editorial</b><small>Separate commissioning and review</small></div></section> :
      <div className="titleGrid">{filtered.map((item, index) => <article className={item.playable ? "playable" : ""} key={item.title}>
        <button className="titleVisual" onClick={item.playable ? openPlayer : undefined} aria-label={item.playable ? `Play ${item.title}` : item.title}>
          <img src={item.playable ? "/hardy/carbon-hunter-poster.jpg" : "/hardy/carbon-hunter-hero.webp"} alt=""/>
          <span className="cardNo">0{index + 1}</span><span className="cardDuration">{item.duration}</span>{item.playable && <span className="playDisc">▶</span>}
        </button>
        <div className="titleBody"><p>{item.eyebrow}</p><h3>{item.title}</h3><small>{item.collection} · {item.model}</small><button onClick={() => toggleSaved(item.title)} aria-label={`Toggle ${item.title} in My List`}>{saved.includes(item.title) ? "✓ In My List" : "+ My List"}</button></div>
      </article>)}</div>}

      <section className="collectionSection"><div className="sectionTitle"><div><p className="hardyKicker">EXPLORE THE ARCHIVE</p><h2>Six ways into Hardy.</h2></div></div><div className="collectionGrid">{collections.map(([name, description, number]) => <button onClick={() => { setTab(name === "Hardy in the Wild" ? "Field Stories" : name === "Class Hardy" ? "Owner’s Guide" : "Series"); setQuery(name); }} key={name}><span>{number}</span><h3>{name}</h3><p>{description}</p><b>Explore collection →</b></button>)}</div></section>

      <section className="modelSection"><div className="sectionTitle"><div><p className="hardyKicker">FIND YOUR HARDY</p><h2>Choose the journey.</h2></div><p>Four model paths · explainers, walk-throughs and field stories</p></div><div className="modelGrid">{models.map(([name, description, label], index) => <article key={name}><span>0{index + 1}</span><small>{label}</small><h3>{name}</h3><p>{description}</p><button onClick={() => { setTab("Rifles"); setQuery(name); }}>Start model journey →</button></article>)}</div></section>

      <section className="ownerEducation"><div><p className="hardyKicker">FIREARMS 101 · HARDY OWNER EDUCATION</p><h2>Know the rifle.<br/>Respect the system.</h2><p>Safe familiarisation, condition checks, bolt removal, barrel changes, cleaning, storage and field preparation—presented as owner education, never as independent editorial.</p><Link href="/">Explore Firearms 101 →</Link></div><ol><li><b>01</b><span><small>START HERE</small>Safe handling and condition checks</span><em>Owner guide</em></li><li><b>02</b><span><small>HYBRID</small>Changing a bolt head safely</span><em>01:49</em></li><li><b>03</b><span><small>CARE</small>Cleaning, inspection and storage</span><em>Series</em></li><li><b>04</b><span><small>FIELD READY</small>Pre-hunt rifle checks</span><em>Checklist</em></li></ol></section>

      <section className="editorialSeparation"><div><span>TNGO EDITORIAL</span><h2>Independent coverage stays independent.</h2></div><p>This official channel contains material supplied by Hardy Rifles. Any TNGO review, investigation or field test appears outside this channel with its own editorial label, methods and commercial-relationship disclosure.</p><button onClick={() => setQuery("TNGO editorial")}>How labelling works →</button></section>

    </section>

    <footer className="hardyFooter"><Link className="tngoBrand" href="/"><img src="/tngo-logo.png" alt="TNGO"/><span>TV</span></Link><p>Built for Freedom. Built for Independence. Built for Shooters.</p><small>18+ · Official brand channel · No commerce</small></footer>
  </main>;
}
