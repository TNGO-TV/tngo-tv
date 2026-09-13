import Link from "next/link";
import { launchManufacturerChannels } from "../../../lib/domain/manufacturer-channels";
import { BrandContactForm } from "../brand-contact-form";
import { BrandSocialLinks } from "../brand-social-links";
import { OfficialMediaLibrary } from "../official-media-library";
import "./hardy.css";

const hardyChannel = launchManufacturerChannels.find((channel) => channel.slug === "hardy-rifles")!;

export default function HardyChannel() {
  return (
    <main className="hardyPage">
      <section className="hardyHero">
        <img className="hardyHeroImage" src="/hardy/carbon-hunter-hero.webp" alt="Hardy Carbon Hunter rifle in a dark studio setting" />
        <div className="hardyHeroShade" />
        <div className="hardyHeroContent">
          <div className="hardyIdentity">
            <div className="hardyMark"><img src="/hardy/hardy-logo-white.png" alt="Hardy — No Compromise" /></div>
            <div><span className="verifiedBrand"><b>✓</b> TNGO Verified Brand</span><p>{hardyChannel.officialChannelDisclosure}</p></div>
          </div>
          <p className="hardyKicker">THE HARDY STANDARD · NEW ZEALAND</p>
          <h1>HARDY RIFLES.</h1>
          <p className="hardyLead">Rifles, precision engineering and field stories. From Hardy Rifles’ official channel.</p>
          <div className="hardyHeroActions"><a className="hardyPrimaryAction" href="#hardy-films">▶ Watch the films</a><a href="#hardy-contact">Contact Hardy</a></div>
        </div>
      </section>

      <div id="hardy-films"><OfficialMediaLibrary slug="hardy-rifles" brandName="Hardy Rifles" disclosure={hardyChannel.officialChannelDisclosure} showHardyJourney /></div>
      <BrandSocialLinks slug="hardy-rifles" brandName="Hardy Rifles" />

      <div id="hardy-contact">
        <BrandContactForm
          slug="hardy-rifles"
          brandName="Hardy Rifles"
          recipients={hardyChannel.contact.recipients.map(({ id, label }) => ({ id, label }))}
          officialContactUrl={hardyChannel.contact.officialUrl}
        />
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
