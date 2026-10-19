/* eslint-disable @next/next/no-html-link-for-pages -- Full document navigation avoids the observed vinext client transition failure into Studio. */
import type { Metadata } from "next";
import { getVerifiedFoundingBrandChannels } from "../../lib/server/founding-brand-channels";
import { SiteHeader } from "../site-header";
import { AgeGateBoundary } from "../age-gate";
import "../destination-visual.css";

export const metadata: Metadata = {
  alternates: { canonical: "/creators" },
  title: "Creators & Studio | TNGO TV",
  description: "Films, courses and official channels. Bring your work to TNGO and enter your creator workspace.",
};

export const dynamic = "force-dynamic";

export default async function CreatorsPage() {
  let activeSlugs: string[] = [];
  try { activeSlugs = (await getVerifiedFoundingBrandChannels()).map(channel => channel.slug); }
  catch { /* Do not link visitors to channels whose public status cannot be verified. */ }
  return <><AgeGateBoundary /><SiteHeader /><main className="destinationPage creatorDestination visualDestination">
    <section className="creatorFilmHero">
      <div className="filmHeroCopy"><h1>GIVE YOUR<br />STORY A<br /><em>SCREEN.</em></h1><div className="destinationActions"><a className="primary" href="/enquire?intent=creator">Pitch ↗</a><a className="ghost" href="#studio">Enter Studio</a></div></div>
      <a className="creatorFilmArtwork" href="/watch" aria-label="Watch Carbon Hunter from the official Hardy Rifles channel"><img src="/hardy/carbon-hunter-poster.jpg" alt="Hikers crossing a mountain ridge in Carbon Hunter" width="676" height="1280" fetchPriority="high" /><span className="filmArtworkCaption"><strong>CARBON HUNTER</strong><span className="artworkPlay">Watch <b aria-hidden="true">▶</b></span></span></a>
    </section>
    <nav className="destinationNav" aria-label="Creators page"><a href="#offering">Your work</a><a href="#studio">Studio workspaces</a></nav>
    <section className="destinationSection" id="offering"><div className="destinationSectionHead"><div><h2>MAKE IT YOURS.</h2></div></div><div className="contributionRows">
      <article><span className="destinationNumber">01 / FILMMAKERS</span><div><h3>Stories worth staying for.</h3></div><a href="/enquire?intent=creator">Pitch ↗</a></article>
      <article><span className="destinationNumber">02 / INSTRUCTORS</span><div><h3>Pass on what you know.</h3><p><a href="/academy">Explore Academy ↗</a></p></div><a href="/enquire?intent=teaching">Discuss teaching →</a></article>
      <article><span className="destinationNumber">03 / BRANDS</span><div><h3>A channel of your own.</h3><p><a href="/brands">Official channels ↗</a></p></div><a href="/enquire?intent=brand">Discuss →</a></article>
    </div><div className="creatorChannelExamples">{activeSlugs.includes("pof-usa") && <a href="/brands/pof-usa"><img src="/brands/pof/media/pof-compact-rifle-sunset.webp" alt="POF USA rifle photographed at sunset" width="1080" height="1080" loading="lazy" /><span><strong>POF USA</strong><span>Explore ↗</span></span></a>}{activeSlugs.includes("archon-firearms") && <a href="/brands/archon-firearms"><img src="/brands/archon/media/archon-pistol-lineup-red.webp" alt="Archon pistol lineup under red studio lighting" width="1800" height="1200" loading="lazy" /><span><strong>ARCHON FIREARMS</strong><span>Explore ↗</span></span></a>}</div></section>
    <section className="destinationSection studioDestination" id="studio"><div className="destinationSectionHead"><div><h2>YOUR NEXT CUT<br />STARTS HERE.</h2></div></div><div className="studioChoices">
      <article><h3>Channel Studio</h3><a className="primary" href="/channel-studio" aria-label="Open Channel Studio">Open →</a></article>
      <article><h3>Course Studio</h3><a className="primary" href="/course-studio" aria-label="Open Course Studio">Open →</a></article>
    </div></section>
    <footer><a href="/">TNGO TV · Home</a><a href="/shooting-sports">Explore Shooting Sports →</a><span>Built for Freedom. Built for Independence. Built for Shooters.</span></footer>
  </main></>;
}
