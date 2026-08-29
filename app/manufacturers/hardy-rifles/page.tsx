"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { launchManufacturerChannels } from "../../../lib/domain/manufacturer-channels";
import { BrandContactForm } from "../brand-contact-form";
import { OfficialMediaLibrary } from "../official-media-library";
import "./hardy.css";

const hardyChannel = launchManufacturerChannels.find((channel) => channel.slug === "hardy-rifles")!;

const chapters = [
  [0, "Compromising nothing"],
  [5, "The calibre range"],
  [10, "Match-grade barrels"],
  [15, "Field set-up"],
  [20, "On target"],
] as const;

export default function HardyChannel() {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(() => typeof window === "undefined" ? 0 : Number(localStorage.getItem("tngo:hardy:progress") ?? 0));
  const videoRef = useRef<HTMLVideoElement>(null);

  const openPlayer = () => {
    setPlaying(true);
    requestAnimationFrame(() => document.getElementById("hardy-player")?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  const jumpTo = (seconds: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = seconds;
    void videoRef.current.play();
  };

  return (
    <main className="hardyPage">
      <header className="hardyTopbar">
        <Link className="tngoBrand" href="/" aria-label="TNGO TV home"><img src="/tngo-logo.png" alt="TNGO" /><span>TV</span></Link>
        <nav aria-label="Hardy official channel navigation"><a href="#meet-the-line-up">Meet the line up</a><a href="#how-it-s-made">How it’s made</a><a href="#class-hardy">Class Hardy</a><a href="#hardy-contact">Contact</a></nav>
      </header>

      <section className="hardyHero">
        <img className="hardyHeroImage" src="/hardy/carbon-hunter-hero.webp" alt="Hardy Carbon Hunter rifle in a dark studio setting" />
        <div className="hardyHeroShade" />
        <div className="hardyHeroContent">
          <div className="hardyIdentity">
            <div className="hardyMark"><img src="/hardy/hardy-logo-white.png" alt="Hardy — No Compromise" /></div>
            <div><span className="verifiedBrand"><b>✓</b> TNGO Verified Brand</span><p>From Hardy Rifles’ official channel.</p></div>
          </div>
          <p className="hardyKicker">THE HARDY STANDARD · NEW ZEALAND</p>
          <h1>Work this good<br /><em>deserves a stage.</em></h1>
          <p className="hardyLead">A retail-ready journey through the rifles, the precision work behind them and the knowledge Hardy shares with every owner.</p>
          <div className="hardyHeroActions"><button onClick={openPlayer}>▶ Watch archive short</button><a href="#meet-the-line-up">Explore the channel</a></div>
        </div>
      </section>

      <nav className="hardyJourney" aria-label="Explore Hardy films by collection">
        <a href="#meet-the-line-up"><span>01</span><b>Meet the line up</b><small>Rifles, walk-throughs and introductions</small></a>
        <a href="#how-it-s-made"><span>02</span><b>How it’s made</b><small>Receivers, barrels and precision engineering</small></a>
        <a href="#class-hardy"><span>03</span><b>Class Hardy</b><small>Knowledge, field stories and owner education</small></a>
      </nav>

      {playing && (
        <section className="hardyPlayer" id="hardy-player">
          <div className="playerStage">
            <video ref={videoRef} controls autoPlay poster="/hardy/carbon-hunter-poster.jpg" onLoadedMetadata={(event) => { event.currentTarget.currentTime = Math.min(progress, event.currentTarget.duration - 0.1); }} onTimeUpdate={(event) => { const value = Math.floor(event.currentTarget.currentTime); setProgress(value); localStorage.setItem("tngo:hardy:progress", String(value)); }}>
              <source src="/hardy/carbon-hunter.mp4" type="video/mp4" />
              <track default kind="captions" src="/hardy/carbon-hunter.vtt" srcLang="en" label="English" />
            </video>
          </div>
          <div className="playerInfo">
            <button className="closePlayer" onClick={() => setPlaying(false)}>Close ×</button>
            <p className="hardyKicker">HARDY ARCHIVE SHORT · ORIGINAL 9:16 FORMAT</p>
            <h2>Project X Carbon Hunter</h2>
            <p>A real Hardy short-form field introduction, preserved in its original portrait frame and never cropped into a landscape master.</p>
            <h3>Chapters</h3>
            <div className="chapterList">{chapters.map(([time, label]) => <button onClick={() => jumpTo(time)} key={time}><b>00:{String(time).padStart(2, "0")}</b><span>{label}</span></button>)}</div>
          </div>
        </section>
      )}

      <OfficialMediaLibrary slug="hardy-rifles" brandName="Hardy Rifles" disclosure="From Hardy Rifles’ official channel." />

      <div id="hardy-contact">
        <BrandContactForm brandName="Hardy Rifles" recipients={hardyChannel.contact.recipients} officialContactUrl={hardyChannel.contact.officialUrl} />
      </div>

      <section className="hardyEditorial">
        <span>TNGO EDITORIAL</span>
        <h2>The official channel and independent coverage stay separate.</h2>
        <p>This channel presents work supplied by Hardy Rifles. Any TNGO review, investigation or field test appears outside it under an independent editorial label and methods.</p>
        <p className="hardyRelationshipDisclosure"><b>Material relationship</b>{hardyChannel.relationshipDisclosure}</p>
      </section>

      <footer className="hardyFooter"><Link className="tngoBrand" href="/"><img src="/tngo-logo.png" alt="TNGO" /><span>TV</span></Link><p>Built for Freedom. Built for Independence. Built for Shooters.</p><small>18+ · Official brand channel · No transactions on TNGO</small></footer>
    </main>
  );
}
